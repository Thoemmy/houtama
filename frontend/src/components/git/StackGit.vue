<template>
    <section v-if="status" class="dk-panel stack-git" aria-labelledby="stack-git-title">
        <header class="dk-panel__head stack-git__head">
            <h2 id="stack-git-title" class="dk-panel__title">{{ $t("git") }}</h2>
            <GitStatePill :summary="status" />
            <span class="stack-git__checked">
                <template v-if="status.fetchedAt">{{ $t("checkedAgo", [ $t("timeAgo", [ ago(status.fetchedAt) ]) ]) }}</template>
            </span>
            <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="rotate" :loading="refreshing" :disabled="refreshing || ctx.processing" :title="$t('checkForChanges')" :aria-label="$t('checkForChanges')" @click="refresh" />
            <DkMenu v-if="$root.can('editor')" align="end" size="sm" icon="ellipsis" :aria-label="$t('gitActions')">
                <DkMenuItem icon="link-slash" danger @click="showUnlink = true">{{ $t("unlinkFromGit") }}</DkMenuItem>
            </DkMenu>
        </header>

        <div class="dk-panel__body stack-git__body">
            <dl class="stack-git__facts">
                <div>
                    <dt>{{ $t("repository") }}</dt>
                    <dd><a :href="status.url" target="_blank" rel="noopener">{{ repoName(status.url) }}</a></dd>
                </div>
                <div>
                    <dt>{{ $t("branch") }}</dt>
                    <dd class="stack-git__mono">{{ status.branch }}</dd>
                </div>
                <div>
                    <dt>{{ $t("folder") }}</dt>
                    <dd class="stack-git__mono">{{ status.path || "/" }}</dd>
                </div>
                <div>
                    <dt>{{ $t("syncedCommit") }}</dt>
                    <dd>
                        <template v-if="status.syncedCommit">
                            <a :href="commitLink(status.url, status.syncedCommit)" target="_blank" rel="noopener" class="stack-git__mono">{{ status.syncedCommit.slice(0, 7) }}</a>
                            <span v-if="status.syncedAt" class="stack-git__muted"> · {{ $t("timeAgo", [ ago(status.syncedAt) ]) }}</span>
                        </template>
                        <span v-else class="stack-git__muted">{{ $t("neverSynced") }}</span>
                    </dd>
                </div>
            </dl>

            <p v-if="status.error" class="stack-git__note stack-git__note--error" role="status">
                <font-awesome-icon icon="triangle-exclamation" aria-hidden="true" /> {{ status.error }}
            </p>
            <p v-if="status.drift" class="stack-git__note stack-git__note--warn">
                <font-awesome-icon icon="pen" aria-hidden="true" /> {{ $t("gitDriftNote") }}
            </p>

            <div v-if="status.envExample" class="stack-git__env" :class="{ 'stack-git__env--missing': status.envMissing.length > 0 }">
                <template v-if="status.envMissing.length > 0">
                    <font-awesome-icon icon="triangle-exclamation" class="stack-git__env-icon" aria-hidden="true" />
                    <div class="stack-git__env-text">
                        <i18n-t keypath="envMissingCount" :plural="status.envMissing.length" tag="p" class="stack-git__env-title">
                            <template #count>{{ status.envMissing.length }}</template>
                            <template #file><code>.env</code></template>
                            <template #example><code>.env.example</code></template>
                        </i18n-t>
                        <div class="stack-git__vars">
                            <code v-for="key in shownMissing" :key="key" class="stack-git__var">{{ key }}</code>
                            <button v-if="hiddenMissing > 0" type="button" class="stack-git__more" @click="showAllMissing = true">{{ $t("andMoreVars", [ hiddenMissing ]) }}</button>
                        </div>
                    </div>
                    <router-link :to="{ query: { tab: 'compose' } }" class="stack-git__env-link">{{ $t("editEnv") }}</router-link>
                </template>
                <template v-else>
                    <font-awesome-icon icon="check" aria-hidden="true" />
                    <i18n-t keypath="envAllSet" tag="span">
                        <template #example><code>.env.example</code></template>
                    </i18n-t>
                </template>
            </div>

            <div class="stack-git__auto">
                <div class="form-check form-switch stack-git__switch">
                    <input id="git-auto-deploy" class="form-check-input" type="checkbox" role="switch" :checked="status.autoDeploy" :disabled="savingAuto || !$root.can('editor')" @change="setAuto(($event.target as HTMLInputElement).checked, status.backupFirst)">
                    <label class="form-check-label" for="git-auto-deploy">{{ $t("autoDeploy") }}</label>
                </div>
                <p class="stack-git__muted stack-git__auto-help">{{ $t("autoDeployHelp") }}</p>
                <div v-if="status.autoDeploy" class="form-check stack-git__backup">
                    <input id="git-backup-first" class="form-check-input" type="checkbox" :checked="status.backupFirst" :disabled="savingAuto" @change="setAuto(true, ($event.target as HTMLInputElement).checked)">
                    <label class="form-check-label" for="git-backup-first">{{ $t("autoDeployBackup") }}</label>
                </div>
                <p v-if="status.autoDeploy && autoText" class="stack-git__auto-last" :class="`stack-git__auto-last--${status.lastAuto?.result}`" role="status">
                    <font-awesome-icon :icon="autoIcon" aria-hidden="true" /> {{ autoText }}
                </p>
            </div>

            <div v-if="status.behind && status.newCommits.length > 0" class="stack-git__commits">
                <h3 class="stack-git__subtitle">{{ $t("newCommits", [ status.newCommits.length ], status.newCommits.length) }}</h3>
                <ul>
                    <li v-for="commit in status.newCommits.slice(0, 5)" :key="commit.oid">
                        <a :href="commitLink(status.url, commit.oid)" target="_blank" rel="noopener" class="stack-git__mono">{{ commit.oid.slice(0, 7) }}</a>
                        <span class="stack-git__message">{{ subject(commit.message) }}</span>
                        <span class="stack-git__muted">{{ commit.author }} · {{ $t("timeAgo", [ ago(commit.date) ]) }}</span>
                    </li>
                </ul>
                <p v-if="status.newCommits.length > 5" class="stack-git__muted">{{ $t("andMoreCommits", [ status.newCommits.length - 5 ]) }}</p>
            </div>

            <div v-if="status.behind || status.changedFiles.length > 0" class="stack-git__actions">
                <DkButton v-if="status.changedFiles.length > 0" size="sm" variant="outline-neutral" icon="code-compare" @click="showDiff = true">{{ $t("showChanges", [ status.changedFiles.length ], status.changedFiles.length) }}</DkButton>
                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="file-import" :disabled="ctx.processing" @click="confirm(false)">{{ $t("syncFiles") }}</DkButton>
                <DkButton v-if="$root.can('editor')" size="sm" variant="primary" icon="cloud-arrow-down" :disabled="ctx.processing" @click="confirm(true)">{{ $t("syncAndDeploy") }}</DkButton>
            </div>
        </div>

        <GitDiffDialog v-if="showDiff" :endpoint="ctx.endpoint" :stack-name="ctx.stack.name" @close="showDiff = false" />

        <DkModal v-model="showConfirm" :title="confirmDeploy ? $t('syncAndDeploy') : $t('syncFiles')" :ok-title="confirmDeploy ? $t('syncAndDeploy') : $t('syncFiles')" :cancel-title="$t('cancel')" @ok="ctx.syncFromGit(confirmDeploy)">
            <p>{{ confirmDeploy ? $t("syncDeployMsg") : $t("syncFilesMsg") }}</p>
            <p v-if="status.drift" class="stack-git__note stack-git__note--warn mb-0">{{ $t("syncOverwritesLocal") }}</p>
            <p v-if="confirmDeploy && status.envMissing.length > 0" class="stack-git__note stack-git__note--warn mb-0">{{ $t("deployEnvMissing", [ status.envMissing.join(", ") ]) }}</p>
        </DkModal>

        <DkModal v-model="showUnlink" :title="$t('unlinkFromGit')" :ok-title="$t('unlinkFromGit')" ok-variant="danger" :cancel-title="$t('cancel')" @ok="unlink">
            {{ $t("unlinkFromGitMsg") }}
        </DkModal>
    </section>
</template>

<script setup lang="ts">
/**
 * Stack overview: the stack's repository, folder and synced commit, new
 * commits that changed its folder, local changes, and Sync / Sync & deploy.
 * Shown only for stacks loaded from Git.
 */
import { computed, getCurrentInstance, ref } from "vue";
import { useI18n } from "vue-i18n";
import DkButton from "../ui/DkButton.vue";
import DkMenu from "../ui/DkMenu.vue";
import DkMenuItem from "../ui/DkMenuItem.vue";
import DkModal from "../ui/DkModal.vue";
import GitStatePill from "./GitStatePill.vue";
import GitDiffDialog from "./GitDiffDialog.vue";
import { commitLink, repoName, subject } from "./git";
import { ago } from "../volumes/volumes";
import { useStackContext } from "../stack/context";

const ctx = useStackContext();
const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const status = computed(() => ctx.gitStatus);
const refreshing = ref(false);
const showDiff = ref(false);
const showConfirm = ref(false);
const confirmDeploy = ref(false);
const showUnlink = ref(false);
const savingAuto = ref(false);

// Long lists of missing variables show the first few until expanded
const MISSING_SHOWN = 8;
const showAllMissing = ref(false);
const shownMissing = computed(() => {
    const missing = status.value?.envMissing ?? [];
    // Hiding only one or two saves nothing
    return showAllMissing.value || missing.length <= MISSING_SHOWN + 2 ? missing : missing.slice(0, MISSING_SHOWN);
});
const hiddenMissing = computed(() => (status.value?.envMissing.length ?? 0) - shownMissing.value.length);

/** The last auto-deploy, or why it waits, in words */
const autoText = computed(() => {
    const last = status.value?.lastAuto;
    if (!last) {
        return "";
    }
    const commit = last.commit.slice(0, 7);
    const when = t("timeAgo", [ ago(last.at) ]);
    switch (last.result) {
        case "deployed": return t("autoDeployed", [ commit, when ]);
        case "synced": return t("autoSyncedOnly", [ commit, when ]);
        case "failed": return t("autoFailed", [ commit, last.reason ?? "" ]);
        default: {
            if (last.reason !== "env") {
                return t("autoWaitingDrift", [ commit ]);
            }
            // A few names fit the sentence; more are listed above
            const missing = last.missing ?? [];
            return missing.length <= 3 ? t("autoWaitingEnv", [ commit, missing.join(", ") ]) : t("autoWaitingEnvMany", [ commit, missing.length ]);
        }
    }
});
const autoIcon = computed(() => ({ deployed: "check",
    synced: "file-import",
    failed: "triangle-exclamation",
    waiting: "pause" })[status.value?.lastAuto?.result ?? "deployed"]);

/**
 * Turn auto-deploy on or off
 * @param autoDeploy On
 * @param backupFirst Back up volumes first
 */
function setAuto(autoDeploy: boolean, backupFirst: boolean) {
    savingAuto.value = true;
    root.emitAgent(ctx.endpoint, "gitSetAutoDeploy", ctx.stack.name, { autoDeploy,
        backupFirst }, (res: { ok: boolean; msg?: string }) => {
        savingAuto.value = false;
        if (!res.ok) {
            root.toastRes(res);
        }
        ctx.loadGitStatus();
    });
}

/** Check the repository for new commits now */
function refresh() {
    refreshing.value = true;
    ctx.refreshGit(() => {
        refreshing.value = false;
    });
}

/**
 * Ask before syncing
 * @param deploy Deploy afterwards
 */
function confirm(deploy: boolean) {
    confirmDeploy.value = deploy;
    showConfirm.value = true;
}

/** Stop loading the stack from Git; its files stay */
function unlink() {
    root.emitAgent(ctx.endpoint, "gitUnlinkStack", ctx.stack.name, (res: { ok: boolean }) => {
        root.toastRes(res);
        ctx.loadGitStatus();
    });
}
</script>

<style scoped lang="scss">
.stack-git {
    margin-bottom: var(--dk-space-4);
}

.stack-git__head {
    flex-wrap: wrap;
    gap: var(--dk-space-2);
}

.stack-git__checked {
    margin-left: auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.stack-git__facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: var(--dk-space-3);
    margin: 0;

    dt {
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
    }

    dd {
        margin: 0;
        overflow-wrap: anywhere;
    }
}

.stack-git__mono {
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
}

.stack-git__muted {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.stack-git__note {
    margin: var(--dk-space-3) 0 0;
    padding: var(--dk-space-2) var(--dk-space-3);
    border-radius: var(--dk-radius-sm);
    font-size: var(--dk-font-size-sm);
}

.stack-git__note--warn {
    background: color-mix(in srgb, var(--dk-color-status-warning) 14%, transparent);
}

.stack-git__note--error {
    background: color-mix(in srgb, var(--dk-color-status-exited) 12%, transparent);
    color: var(--dk-color-status-exited);
}

.stack-git__commits {
    margin-top: var(--dk-space-3);

    ul {
        margin: 0;
        padding: 0;
        list-style: none;
    }

    li {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0 var(--dk-space-2);
        padding: var(--dk-space-1) 0;
    }
}

.stack-git__subtitle {
    margin: 0 0 var(--dk-space-1);
    font-size: var(--dk-font-size-sm);
    font-weight: 600;
}

.stack-git__message {
    min-width: 0;
    color: var(--dk-color-text-strong);
}

.stack-git__env {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--dk-space-1) var(--dk-space-2);
    margin-top: var(--dk-space-3);
    font-size: var(--dk-font-size-sm);

    svg {
        color: var(--dk-color-status-active);
    }
}

.stack-git__env--missing {
    flex-wrap: nowrap;
    align-items: flex-start;
    padding: var(--dk-space-2) var(--dk-space-3);
    border-radius: var(--dk-radius-sm);
    background: color-mix(in srgb, var(--dk-color-status-warning) 14%, transparent);

    svg {
        color: var(--dk-color-status-warning);
    }
}

.stack-git__env-icon {
    flex: none;
    margin-top: 3px;
}

.stack-git__env-text {
    flex: 1;
    min-width: 0;
}

.stack-git__env-title {
    margin: 0 0 var(--dk-space-1);
}

.stack-git__vars {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}

.stack-git__more {
    padding: 0 6px;
    border: 0;
    border-radius: var(--dk-radius-sm);
    background: none;
    color: var(--dk-color-accent-text);
    font-size: var(--dk-font-size-xs);
    font-weight: 500;

    &:hover {
        text-decoration: underline;
    }
}

.stack-git__var {
    padding: 0 5px;
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-strong);
}

.stack-git__env-link {
    margin-left: auto;
    white-space: nowrap;
}

.stack-git__auto {
    margin-top: var(--dk-space-3);
    padding-top: var(--dk-space-3);
    border-top: 1px solid var(--dk-color-border);
}

.stack-git__switch {
    margin: 0;
    font-weight: 500;
}

.stack-git__auto-help {
    margin: 2px 0 0;
}

.stack-git__backup {
    margin: var(--dk-space-2) 0 0;
    font-size: var(--dk-font-size-sm);
}

.stack-git__auto-last {
    margin: var(--dk-space-2) 0 0;
    font-size: var(--dk-font-size-sm);
    overflow-wrap: anywhere;
}

.stack-git__auto-last--deployed svg {
    color: var(--dk-color-status-active);
}

.stack-git__auto-last--waiting {
    color: var(--dk-color-status-warning);
}

.stack-git__auto-last--failed {
    color: var(--dk-color-status-exited);
}

.stack-git__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-2);
    margin-top: var(--dk-space-3);
}
</style>
