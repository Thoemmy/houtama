<template>
    <div class="stack-head">
        <div class="stack-head__main">
            <p v-if="ctx.isEditMode && !ctx.isAdd" class="stack-head__eyebrow">{{ $t("editingStack") }}</p>
            <h1 v-if="ctx.isAdd" class="stack-head__title">
                {{ $t("newStack") }}
                <span v-if="ctx.changeCount > 0" class="stack-head__changes">{{ $t("unsavedChanges", [ ctx.changeCount ], ctx.changeCount) }}</span>
            </h1>
            <h1 v-else-if="ctx.isEditMode" class="stack-head__title">
                {{ ctx.stack.name }}
                <span class="stack-head__changes" :class="{ 'stack-head__changes--none': ctx.changeCount === 0 }">
                    {{ ctx.changeCount > 0 ? $t("unsavedChanges", [ ctx.changeCount ], ctx.changeCount) : $t("noUnsavedChanges") }}
                </span>
            </h1>
            <h1 v-else class="stack-head__title">
                {{ ctx.stack.name }}
                <DkStatus v-if="degraded" state="degraded" :label="$t('degradedSummary', [ upCount, serviceCount ])" pill />
                <Uptime v-else :stack="ctx.globalStack" />
                <button v-if="ctx.gitStatus" type="button" class="stack-head__git" :title="$t('showGitDetails')" @click="ctx.showTab('overview')">
                    <GitStatePill :summary="ctx.gitStatus" />
                </button>
                <span v-if="$root.agentCount > 1" class="stack-head__chip">
                    <font-awesome-icon icon="server" aria-hidden="true" />
                    {{ ctx.endpoint ? ctx.endpointDisplay : $t("thisHost") }}
                </span>
            </h1>

            <div v-if="!ctx.isAdd && (urls.length > 0 || ctx.stack.isManagedByKontama)" class="stack-head__meta">
                <a v-for="item in urls" :key="item.url" :href="item.url" target="_blank" rel="noopener" class="stack-head__link">
                    {{ item.display }}
                    <font-awesome-icon icon="arrow-up-right-from-square" aria-hidden="true" />
                </a>
                <span v-if="ctx.stack.isManagedByKontama && ctx.stack.composeFileName" class="stack-head__file">{{ ctx.stack.composeFileName }}</span>
                <span v-if="!ctx.isEditMode && serviceCount > 0 && !degraded && upCount > 0" class="stack-head__summary">
                    {{ $t("upSummary", [ upCount, serviceCount ]) }}
                </span>
            </div>
        </div>

        <!-- Phones: the actions are in the bar at the bottom and the ⋯ menu at the top (pages/Compose.vue) -->
        <StackToolbar v-if="ctx.stack.isManagedByKontama && !$root.isMobile" class="stack-head__actions" />
    </div>
</template>

<script setup lang="ts">
/**
 * Top of the stack page: name, status, host, links from x-dockge.urls, the
 * compose file, and the actions. "Degraded" when the stack runs but not all
 * of its services are up.
 */
import { computed } from "vue";
import Uptime from "../Uptime.vue";
import DkStatus from "../ui/DkStatus.vue";
import StackToolbar from "./StackToolbar.vue";
import GitStatePill from "../git/GitStatePill.vue";
import { useStackContext } from "./context";
import { isUp, serviceState } from "./services";

const ctx = useStackContext();

const serviceNames = computed(() => Object.keys(ctx.jsonConfig.services ?? {}));
const serviceCount = computed(() => serviceNames.value.length);
const upCount = computed(() => serviceNames.value.filter(name => isUp(serviceState(ctx.serviceStatusList, name))).length);

/** Running, but some services are down or unhealthy */
const degraded = computed(() => ctx.active && Object.keys(ctx.serviceStatusList).length > 0 && upCount.value < serviceCount.value);

/** Links from `x-dockge.urls`, with .env variables substituted */
const urls = computed(() => {
    const list = ctx.envsubstJSONConfig["x-dockge"]?.urls;
    if (!Array.isArray(list)) {
        return [];
    }
    return list.map((url: string) => {
        let display;
        try {
            const obj = new URL(url);
            const pathname = obj.pathname === "/" ? "" : obj.pathname;
            display = obj.host + pathname + obj.search;
        } catch (e) {
            display = url;
        }
        return {
            display,
            url,
        };
    });
});
</script>

<style scoped lang="scss">
.stack-head__git {
    display: inline-flex;
    align-items: center;
    padding: 0;
    border: 0;
    background: none;
    line-height: 1;

    // Same size as the status pill next to it
    :deep(.git-pill) {
        padding: 0.15em 0.65em;
        font-size: var(--dk-font-size-sm);
        font-weight: 600;
        line-height: 1.4;
    }
}

.stack-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--dk-space-4);
    margin-bottom: var(--dk-space-5);
}

.stack-head__main {
    flex: 1 1 320px;
    min-width: 0;
}

.stack-head__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3);
    margin: 0;
    color: var(--dk-color-text-strong);
    // Same as the other pages' titles (.dk-page-title)
    font-size: var(--dk-font-size-xl);
    font-weight: 500;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
}

.stack-head__eyebrow {
    margin: 0 0 var(--dk-space-1);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.stack-head__changes {
    padding: 0.15em 0.65em;
    border-radius: var(--dk-radius-pill);
    background-color: color-mix(in srgb, var(--dk-color-status-warning) 16%, transparent);
    color: var(--dk-color-status-warning);
    font-size: var(--dk-font-size-sm);
    font-weight: 600;
    letter-spacing: 0;
}

.stack-head__changes--none {
    background-color: var(--dk-color-surface-sunken);
    color: var(--dk-color-text-muted);
    font-weight: 400;
}

.stack-head__chip {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    padding: 0.15em 0.65em;
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-pill);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
    font-weight: 400;
    letter-spacing: 0;
}

.stack-head__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2) var(--dk-space-3);
    margin-top: var(--dk-space-2);
    font-size: var(--dk-font-size-sm);
}

.stack-head__link {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    padding: 0.1em 0.6em;
    border-radius: var(--dk-radius-xs);
    background-color: color-mix(in srgb, var(--dk-color-accent) 14%, transparent);
    color: var(--dk-color-text-strong);
    text-decoration: none;

    svg {
        color: var(--dk-color-accent);
        font-size: 0.8em;
    }

    &:hover {
        background-color: color-mix(in srgb, var(--dk-color-accent) 24%, transparent);
    }
}

.stack-head__file,
.stack-head__summary {
    color: var(--dk-color-text-muted);
}

.stack-head__file {
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
}

.stack-head__actions {
    flex: 0 1 auto;
    min-width: 0;
}
</style>
