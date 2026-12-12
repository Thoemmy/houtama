<template>
    <DkModal :model-value="true" :title="$t('importStacksFrom', [ repoName(repo.url) ])" size="lg" :busy="busy" keep-open-on-ok :ok-title="selectedCount > 0 ? $t('importStacks', [ selectedCount ], selectedCount) : $t('importStacksNone')" :cancel-title="$t('cancel')" @ok="submit" @update:model-value="!$event && emit('close')">
        <p class="import__intro">{{ $t("importStacksIntro") }}</p>

        <p v-if="loading" class="import__empty">{{ $t("loading") }}</p>
        <p v-else-if="loadError" class="import__error" role="alert">{{ loadError }}</p>
        <p v-else-if="rows.length === 0" class="import__empty">{{ $t("noComposeFolders") }}</p>
        <ul v-else class="import__list">
            <li class="import__row import__head" aria-hidden="true">
                <span>{{ $t("importFolderColumn") }}</span>
                <span>{{ $t("importNameColumn") }}</span>
            </li>
            <li v-for="row in rows" :key="row.path" class="import__row" :class="{ 'import__row--off': !row.available }">
                <label class="form-check import__check">
                    <input v-model="row.selected" type="checkbox" class="form-check-input" :disabled="!row.available" :aria-label="$t('importFolder', [ row.path || '/' ])">
                    <span class="import__path">{{ row.path || "/" }}</span>
                    <span v-if="!row.path" class="import__note">{{ $t("repoRoot") }}</span>
                </label>
                <div class="import__name">
                    <span v-if="row.linkedAs" class="import__note">{{ $t("alreadyLinkedAs", [ row.linkedAs ]) }}</span>
                    <template v-else>
                        <label :for="`import-name-${row.path}`" class="import__name-label">{{ $t("importNameColumn") }}</label>
                        <input :id="`import-name-${row.path}`" v-model="row.name" type="text" class="form-control form-control-sm" :disabled="!row.selected" spellcheck="false" @input="row.name = row.name.toLowerCase()">
                        <span v-if="nameProblem(row)" class="import__note import__note--warn">{{ nameProblem(row) }}</span>
                    </template>
                </div>
            </li>
        </ul>
        <p v-if="error" class="import__error" role="alert">{{ error }}</p>
    </DkModal>
</template>

<script setup lang="ts">
/**
 * Create stacks from the folders of a repository that hold a compose file.
 * Each gets a name (the folder's, editable); a folder already linked, or
 * whose name a stack already has, can't be chosen as is.
 */
import { computed, getCurrentInstance, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import DkModal from "../ui/DkModal.vue";
import { repoName } from "./git";
import type { GitFolder, GitRepo } from "./git";

const props = defineProps<{
    endpoint: string;
    repo: GitRepo;
}>();

const emit = defineEmits<{
    (e: "close"): void;
    (e: "imported", names: string[]): void;
}>();

const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

interface Row extends GitFolder {
    selected: boolean;
    available: boolean;
}

const rows = reactive<Row[]>([]);
const loading = ref(true);
const loadError = ref("");
const busy = ref(false);
const error = ref("");

root.emitAgent(props.endpoint, "gitScanRepo", props.repo.id, (res: { ok: boolean; msg?: string; folders?: GitFolder[] }) => {
    loading.value = false;
    if (!res.ok) {
        loadError.value = res.msg ?? t("loadFailed");
        return;
    }
    for (const folder of res.folders ?? []) {
        rows.push({ ...folder,
            available: !folder.linkedAs,
            selected: !folder.linkedAs && !folder.exists });
    }
});

/** Names of stacks on this host */
const existingNames = computed(() => new Set(Object.values(root.completeStackList ?? {})
    .filter((stack) => ((stack as { endpoint?: string }).endpoint ?? "") === props.endpoint)
    .map((stack) => (stack as { name: string }).name)));

/**
 * Why a chosen name can't be used
 * @param row Folder
 * @returns Reason, or ""
 */
function nameProblem(row: Row): string {
    if (!row.selected) {
        return "";
    }
    if (!/^[a-z0-9_-]+$/.test(row.name)) {
        return t("stackNameInvalid");
    }
    if (existingNames.value.has(row.name)) {
        return t("stackNameTaken");
    }
    if (rows.filter(other => other.selected && other.name === row.name).length > 1) {
        return t("stackNameTwice");
    }
    return "";
}

const selectedCount = computed(() => rows.filter(row => row.selected).length);

/** Create the chosen stacks */
function submit() {
    const chosen = rows.filter(row => row.selected);
    if (chosen.length === 0 || busy.value) {
        return;
    }
    if (chosen.some(row => nameProblem(row))) {
        error.value = t("fixStackNames");
        return;
    }
    busy.value = true;
    error.value = "";
    root.emitAgent(props.endpoint, "gitImportStacks", props.repo.id, chosen.map(row => ({ path: row.path,
        name: row.name })), (res: { ok: boolean; msg?: string; created?: string[] }) => {
        busy.value = false;
        const created = res.created ?? [];
        if (created.length > 0) {
            root.toastSuccess(t("stacksImported", [ created.join(", ") ]));
            emit("imported", created);
        }
        if (res.ok) {
            emit("close");
        } else {
            error.value = res.msg ?? t("loadFailed");
            // Those that worked are no longer to choose
            for (const row of rows) {
                if (created.includes(row.name)) {
                    row.selected = false;
                    row.available = false;
                    row.linkedAs = row.name;
                }
            }
        }
    });
}
</script>

<style scoped lang="scss">
.import__intro {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.import__empty {
    margin: var(--dk-space-4) 0;
    color: var(--dk-color-text-muted);
    text-align: center;
}

.import__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.import__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--dk-space-2) var(--dk-space-3);
    align-items: center;
    padding: var(--dk-space-2) 0;
    border-top: 1px solid var(--dk-color-border);

    @media (max-width: 575px) {
        grid-template-columns: minmax(0, 1fr);
    }
}

// Column titles; on phones each field has its own label instead
.import__head {
    padding-bottom: var(--dk-space-1);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 600;

    span:first-child {
        padding-left: calc(1em + var(--dk-space-2) + 0.25rem);
    }

    @media (max-width: 575px) {
        display: none;
    }
}

.import__head + .import__row {
    border-top: 0;
}

.import__name-label {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);

    @media (min-width: 576px) {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
    }
}

.import__row--off {
    color: var(--dk-color-text-muted);
}

.import__check {
    display: flex;
    gap: var(--dk-space-2);
    align-items: center;
    margin: 0;
    min-width: 0;
}

.import__path {
    overflow: hidden;
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.import__name {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.import__note {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.import__note--warn {
    color: var(--dk-color-status-warning);
}

.import__error {
    margin: var(--dk-space-3) 0 0;
    padding: var(--dk-space-2) var(--dk-space-3);
    border-radius: var(--dk-radius-sm);
    background: color-mix(in srgb, var(--dk-color-status-exited) 12%, transparent);
    color: var(--dk-color-status-exited);
    font-size: var(--dk-font-size-sm);
}
</style>
