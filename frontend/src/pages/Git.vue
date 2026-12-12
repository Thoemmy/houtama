<template>
    <div class="git-page">
        <header class="git-page__head">
            <h1 v-if="!inSettings" class="dk-page-title git-page__title">{{ $t("gitRepositories") }}</h1>
            <HostPicker />
            <div class="git-page__actions">
                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="rotate" :loading="refreshing === 'all'" :disabled="!!refreshing || repos.length === 0" @click="refresh()">{{ $t("checkForChanges") }}</DkButton>
                <DkButton v-if="$root.can('admin')" size="sm" variant="primary" icon="plus" @click="dialog = { kind: 'add' }">{{ $t("addRepository") }}</DkButton>
            </div>
        </header>

        <p v-if="!inSettings" class="git-page__intro">{{ $t("gitIntro") }}</p>

        <p v-if="loading && repos.length === 0" class="dk-panel dk-panel__empty">{{ $t("loading") }}</p>
        <p v-else-if="error" class="dk-panel dk-panel__empty">{{ error }}</p>
        <div v-else-if="repos.length === 0" class="dk-panel git-empty">
            <font-awesome-icon icon="code-branch" class="git-empty__icon" aria-hidden="true" />
            <p>{{ $t("noRepositories") }}</p>
            <DkButton v-if="$root.can('admin')" variant="primary" icon="plus" @click="dialog = { kind: 'add' }">{{ $t("addRepository") }}</DkButton>
        </div>

        <section v-for="repo in repos" :key="repo.id" class="dk-panel git-repo" :aria-labelledby="`repo-${repo.id}`">
            <header class="dk-panel__head git-repo__head">
                <div class="git-repo__title">
                    <h2 :id="`repo-${repo.id}`" class="dk-panel__title">
                        <a :href="repo.url" target="_blank" rel="noopener" class="git-repo__link">{{ repoName(repo.url) }}</a>
                    </h2>
                    <span class="git-repo__chip"><font-awesome-icon icon="code-branch" aria-hidden="true" /> {{ repo.branch }}</span>
                    <span v-if="repo.hasToken" class="git-repo__chip" :title="$t('usesToken')"><font-awesome-icon icon="key" aria-hidden="true" /><span class="visually-hidden">{{ $t("usesToken") }}</span></span>
                </div>
                <div class="git-repo__actions">
                    <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="rotate" :loading="refreshing === repo.id" :disabled="!!refreshing" :title="$t('checkForChanges')" :aria-label="`${$t('checkForChanges')}: ${repoName(repo.url)}`" @click="refresh(repo)" />
                    <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="file-import" :disabled="!repo.headCommit" @click="dialog = { kind: 'import', repo }">{{ $t("importStacksButton") }}</DkButton>
                    <DkMenu v-if="$root.can('admin')" align="end" size="sm" icon="ellipsis" :aria-label="$t('repositoryActions', [ repoName(repo.url) ])">
                        <DkMenuItem icon="pen" @click="dialog = { kind: 'edit', repo }">{{ $t("editRepository") }}</DkMenuItem>
                        <DkMenuItem icon="trash" danger @click="dialog = { kind: 'remove', repo }">{{ $t("removeRepository") }}</DkMenuItem>
                    </DkMenu>
                </div>
            </header>

            <div class="git-repo__meta">
                <span v-if="repo.error" class="git-repo__error" role="status"><font-awesome-icon icon="triangle-exclamation" aria-hidden="true" /> {{ repo.error }}</span>
                <template v-else-if="repo.headCommit">
                    <a :href="commitLink(repo.url, repo.headCommit)" target="_blank" rel="noopener" class="git-mono">{{ repo.headCommit.slice(0, 7) }}</a>
                </template>
                <span v-if="repo.fetchedAt">{{ $t("checkedAgo", [ $t("timeAgo", [ ago(repo.fetchedAt) ]) ]) }}</span>
                <span class="git-repo__interval">{{ $t("checksEveryMinutes", [ repo.fetchMinutes ], repo.fetchMinutes) }}</span>
            </div>

            <p v-if="repo.stacks.length === 0" class="dk-panel__empty git-repo__none">{{ $t("noLinkedStacks") }}</p>
            <ul v-else class="git-stacks">
                <li v-for="name in repo.stacks" :key="name" class="git-stack">
                    <router-link :to="stackLink(name, endpoint)" class="git-stack__name">{{ name }}</router-link>
                    <span class="git-stack__state">
                        <span v-if="summaryOf(name)?.auto" class="git-repo__chip git-stack__auto"><font-awesome-icon icon="rotate" aria-hidden="true" /> {{ $t("autoDeployChip") }}</span>
                        <GitStatePill v-if="summaryOf(name)" :summary="summaryOf(name)!" />
                    </span>
                </li>
            </ul>
        </section>

        <RepoDialog v-if="dialog?.kind === 'add'" :endpoint="endpoint" @close="dialog = null" @saved="load" />
        <RepoDialog v-if="dialog?.kind === 'edit'" :endpoint="endpoint" :repo="dialog.repo" @close="dialog = null" @saved="load" />
        <ImportDialog v-if="dialog?.kind === 'import'" :endpoint="endpoint" :repo="dialog.repo" @close="dialog = null" @imported="load" />
        <DkModal v-if="dialog?.kind === 'remove'" :model-value="true" :title="$t('removeRepository')" :ok-title="$t('removeRepository')" ok-variant="danger" :cancel-title="$t('cancel')" @ok="remove(dialog.repo)" @update:model-value="!$event && (dialog = null)">
            <p>{{ $t("removeRepositoryMsg", [ repoName(dialog.repo.url) ]) }}</p>
            <p v-if="dialog.repo.stacks.length > 0" class="mb-0">{{ $t("removeRepositoryStacks", [ dialog.repo.stacks.join(", ") ]) }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * Git repositories of a host, and the stacks loaded from each. Add a
 * repository, check it for new commits now, create stacks from its folders.
 */
import { computed, getCurrentInstance, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import DkButton from "../components/ui/DkButton.vue";
import DkMenu from "../components/ui/DkMenu.vue";
import DkMenuItem from "../components/ui/DkMenuItem.vue";
import DkModal from "../components/ui/DkModal.vue";
import HostPicker, { hostFromRoute } from "../components/HostPicker.vue";
import RepoDialog from "../components/git/RepoDialog.vue";
import ImportDialog from "../components/git/ImportDialog.vue";
import GitStatePill from "../components/git/GitStatePill.vue";
import { commitLink, repoName } from "../components/git/git";
import type { GitRepo, GitSummary } from "../components/git/git";
import { ago, stackLink } from "../components/volumes/volumes";

type Dialog = { kind: "add" } | { kind: "edit" | "import" | "remove"; repo: GitRepo } | null;

const { t } = useI18n();
const route = useRoute();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const endpoint = computed(() => hostFromRoute(route.query.host));
/** Shown in Settings → Git repositories, under the settings page's own title */
const inSettings = computed(() => route.path.startsWith("/settings"));
const repos = ref<GitRepo[]>([]);
const loading = ref(false);
const error = ref("");
/** "all", or the id of the repository being fetched */
const refreshing = ref<number | "all" | null>(null);
const dialog = ref<Dialog>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

/** Load the list, and again every minute (the server fetches every 5) */
function load() {
    clearTimeout(timer);
    loading.value = true;
    const key = endpoint.value;
    root.emitAgent(key, "gitRepoList", (res: { ok: boolean; msg?: string; repos?: GitRepo[] }) => {
        if (key !== endpoint.value) {
            return;
        }
        loading.value = false;
        if (res.ok) {
            repos.value = res.repos ?? [];
            error.value = "";
        } else {
            error.value = res.msg ?? t("loadFailed");
        }
        timer = setTimeout(load, 60 * 1000);
    });
}

watch(endpoint, () => {
    repos.value = [];
    load();
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));

/**
 * Fetch one repository, or all, now
 * @param repo Repository; none for all
 */
function refresh(repo?: GitRepo) {
    refreshing.value = repo ? repo.id : "all";
    const args = repo ? [ repo.id ] : [];
    root.emitAgent(endpoint.value, "gitRefresh", ...args, (res: { ok: boolean; msg?: string; repos?: GitRepo[] }) => {
        refreshing.value = null;
        if (res.ok) {
            repos.value = res.repos ?? [];
        } else {
            root.toastRes(res);
        }
    });
}

/**
 * Remove a repository; its stacks stay, unlinked
 * @param repo Repository
 */
function remove(repo: GitRepo) {
    root.emitAgent(endpoint.value, "gitRemoveRepo", repo.id, (res: { ok: boolean; msg?: string }) => {
        root.toastRes(res);
        load();
    });
}

/**
 * A stack's state against Git, from the stack list
 * @param name Stack
 * @returns behind/drift/error, or undefined
 */
function summaryOf(name: string): GitSummary | undefined {
    const stack = root.completeStackList?.[`${name}_${endpoint.value}`] as { git?: GitSummary } | undefined;
    return stack?.git;
}
</script>

<style scoped lang="scss">
.git-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2) var(--dk-space-3);
    margin-bottom: var(--dk-space-4);
}

.git-page__title {
    margin: 0;
    font-size: var(--dk-font-size-xl);
}

.git-page__actions {
    display: flex;
    gap: var(--dk-space-2);
    margin-left: auto;
}

.git-page__intro {
    max-width: 70ch;
    margin-bottom: var(--dk-space-4);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.git-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-6) var(--dk-space-4);
    color: var(--dk-color-text-muted);
    text-align: center;

    p {
        margin: 0;
    }
}

.git-empty__icon {
    font-size: 1.75rem;
}

.git-repo {
    margin-bottom: var(--dk-space-4);
    overflow: hidden;
}

.git-repo__head {
    flex-wrap: wrap;
    gap: var(--dk-space-2);
}

.git-repo__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2);
    min-width: 0;
}

.git-repo__link {
    color: inherit;
    text-decoration: none;
    word-break: break-all;

    &:hover {
        text-decoration: underline;
    }
}

.git-repo__chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    padding: 0 8px;
    border-radius: var(--dk-radius-pill);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    line-height: 1.7;
}

.git-repo__actions {
    display: flex;
    gap: var(--dk-space-1);
    margin-left: auto;
}

.git-repo__meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-1) var(--dk-space-3);
    padding: var(--dk-space-2) var(--dk-space-4);
    border-bottom: 1px solid var(--dk-color-border);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.git-repo__error {
    color: var(--dk-color-status-exited);
}

.git-mono {
    font-family: var(--dk-font-mono);
}

.git-repo__none {
    margin: 0;
}

.git-stacks {
    margin: 0;
    padding: 0;
    list-style: none;
}

.git-stack {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dk-space-3);
    padding: var(--dk-space-2) var(--dk-space-4);

    & + & {
        border-top: 1px solid var(--dk-color-border);
    }
}

.git-stack__state {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
}

.git-stack__auto {
    font-family: inherit;
}

.git-stack__name {
    color: var(--dk-color-text-strong);
    font-weight: 500;
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
}
</style>
