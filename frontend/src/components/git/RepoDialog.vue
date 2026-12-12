<template>
    <DkModal :model-value="true" :title="repo ? $t('editRepository') : $t('addRepository')" :busy="busy" :ok-title="repo ? $t('Save') : $t('addRepository')" keep-open-on-ok :cancel-title="$t('cancel')" @ok="submit" @update:model-value="!$event && emit('close')">
        <form class="repo-form" @submit.prevent="submit">
            <div>
                <label for="repo-url" class="form-label">{{ $t("repositoryURL") }}</label>
                <input id="repo-url" v-model="url" type="url" class="form-control" placeholder="https://github.com/owner/homelab" :disabled="!!repo" required autocomplete="off" spellcheck="false">
            </div>
            <div>
                <label for="repo-branch" class="form-label">{{ $t("branch") }}</label>
                <input id="repo-branch" v-model="branch" type="text" class="form-control" placeholder="main" autocomplete="off" spellcheck="false">
            </div>
            <div>
                <label for="repo-token" class="form-label">{{ $t("accessToken") }} <span class="repo-form__optional">{{ $t("optional") }}</span></label>
                <input id="repo-token" v-model="token" type="password" class="form-control" :placeholder="repo?.hasToken ? $t('tokenKept') : ''" autocomplete="off" aria-describedby="repo-token-hint">
                <p id="repo-token-hint" class="repo-form__hint">{{ $t("accessTokenHint") }}</p>
                <label v-if="repo?.hasToken" class="form-check repo-form__check">
                    <input v-model="removeToken" type="checkbox" class="form-check-input">
                    <span class="form-check-label">{{ $t("removeToken") }}</span>
                </label>
            </div>
            <div>
                <label for="repo-interval" class="form-label">{{ $t("repoCheckInterval") }}</label>
                <select id="repo-interval" v-model.number="fetchMinutes" class="form-select" aria-describedby="repo-interval-hint">
                    <option v-for="minutes in FETCH_CHOICES" :key="minutes" :value="minutes">{{ $t("everyMinutes", [ minutes ], minutes) }}</option>
                </select>
                <p id="repo-interval-hint" class="repo-form__hint">{{ $t("repoCheckIntervalHint") }}</p>
            </div>
            <p v-if="error" class="repo-form__error" role="alert">{{ error }}</p>
            <button type="submit" hidden />
        </form>
    </DkModal>
</template>

<script setup lang="ts">
/**
 * Add a repository (URL, branch, token), or change one's branch or token.
 * Kontama tries the repository before saving, so a wrong URL or token shows here.
 */
import { getCurrentInstance, ref } from "vue";
import { useI18n } from "vue-i18n";
import DkModal from "../ui/DkModal.vue";
import { FETCH_CHOICES } from "./git";
import type { GitRepo } from "./git";

const props = defineProps<{
    endpoint: string;
    /** The repository to edit; none to add one */
    repo?: GitRepo;
}>();

const emit = defineEmits<{
    (e: "close"): void;
    (e: "saved", repo?: GitRepo): void;
}>();

const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const url = ref(props.repo?.url ?? "");
const branch = ref(props.repo?.branch ?? "main");
const token = ref("");
const removeToken = ref(false);
const fetchMinutes = ref(props.repo?.fetchMinutes ?? 5);
const busy = ref(false);
const error = ref("");

/** Save; on an error the dialog stays open and says why */
function submit() {
    if (busy.value) {
        return;
    }
    if (!props.repo && url.value.trim() === "") {
        error.value = t("repositoryURLRequired");
        return;
    }
    busy.value = true;
    error.value = "";
    const done = (res: { ok: boolean; msg?: string; msgi18n?: boolean; repo?: GitRepo }) => {
        busy.value = false;
        if (res.ok) {
            root.toastRes(res);
            emit("saved", res.repo);
            emit("close");
        } else {
            error.value = res.msg ? (res.msgi18n ? t(res.msg) : res.msg) : t("loadFailed");
        }
    };
    if (props.repo) {
        const input: Record<string, string | number> = { branch: branch.value,
            fetchMinutes: fetchMinutes.value };
        if (removeToken.value) {
            input.token = "";
        } else if (token.value.trim()) {
            input.token = token.value;
        }
        root.emitAgent(props.endpoint, "gitUpdateRepo", props.repo.id, input, done);
    } else {
        root.emitAgent(props.endpoint, "gitAddRepo", { url: url.value,
            branch: branch.value,
            token: token.value,
            fetchMinutes: fetchMinutes.value }, done);
    }
}
</script>

<style scoped lang="scss">
.repo-form {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-3);
}

.repo-form__optional {
    color: var(--dk-color-text-muted);
    font-weight: 400;
}

.repo-form__hint {
    margin: var(--dk-space-1) 0 0;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.repo-form__check {
    margin-top: var(--dk-space-2);
    font-size: var(--dk-font-size-sm);
}

.repo-form__error {
    margin: 0;
    padding: var(--dk-space-2) var(--dk-space-3);
    border-radius: var(--dk-radius-sm);
    background: color-mix(in srgb, var(--dk-color-status-exited) 12%, transparent);
    color: var(--dk-color-status-exited);
    font-size: var(--dk-font-size-sm);
}
</style>
