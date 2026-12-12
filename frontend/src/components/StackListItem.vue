<template>
    <router-link :to="url" :class="{ dim: !stack.isManagedByKontama, detailed }" class="item">
        <DkStatus v-if="degraded" state="degraded" hide-label class="item__status" />
        <DkStatus v-else :status="stack.status" hide-label class="item__status" />
        <span class="item__text">
            <span class="item__name">{{ stack.name }}<GitStatePill v-if="stack.git" :summary="stack.git" compact class="item__git" /></span>
            <span v-if="detailed" class="item__sub">{{ subtitle }}</span>
        </span>
        <template v-if="!detailed && stack.isManagedByKontama">
            <span class="item__meta" :title="$t('containersUp')">{{ containersText }}</span>
            <span class="item__meta item__cpu" :title="$t('cpu')">{{ cpuText }}</span>
        </template>
        <font-awesome-icon v-if="detailed" icon="chevron-right" class="item__chevron" aria-hidden="true" />
    </router-link>
</template>

<script>
import DkStatus from "./ui/DkStatus.vue";
import GitStatePill from "./git/GitStatePill.vue";
import { RUNNING, statusNameShort } from "../../../common/util-common";
import { stackSummary } from "./hostData";

export default {
    components: {
        DkStatus,
        GitStatePill,
    },
    props: {
        /** Stack this represents */
        stack: {
            type: Object,
            default: null,
        },
        /** Two-line row with the status written out and a chevron (stacks page) */
        detailed: {
            type: Boolean,
            default: false,
        },
    },
    computed: {
        url() {
            if (this.stack.endpoint) {
                return `/compose/${this.stack.name}/${this.stack.endpoint}`;
            } else {
                return `/compose/${this.stack.name}`;
            }
        },

        /** Containers up, CPU and memory, once the host's data came (hostData.ts) */
        summary() {
            return stackSummary(this.stack);
        },

        /** Running, but not all of its containers are up */
        degraded() {
            return this.stack.status === RUNNING && !!this.summary && this.summary.up < this.summary.containers;
        },

        /** Sidebar: containers up of all ("4/5"), or a dash without containers */
        containersText() {
            const summary = this.summary;
            return summary && summary.containers > 0 ? `${summary.up}/${summary.containers}` : "—";
        },

        /** Sidebar: CPU of a running stack */
        cpuText() {
            const cpu = this.summary?.cpu;
            return this.stack.status === RUNNING && cpu !== undefined ? `${cpu.toFixed(1)}%` : "—";
        },

        /**
         * Status in words, or for a running stack its containers and CPU
         * ("3 running · 2.1% CPU", "2/3 up · 12% CPU"), and a note for
         * stacks Kontama doesn't manage
         */
        subtitle() {
            const key = statusNameShort(this.stack.status);
            let text = key === "?" ? this.$t("unknown") : this.$t(key);
            const summary = this.stack.status === RUNNING ? this.summary : undefined;
            if (summary && summary.containers > 0) {
                text = this.degraded ? this.$t("upCount", [ summary.up, summary.containers ]) : this.$t("runningCount", [ summary.containers ], summary.containers);
                if (summary.cpu !== undefined) {
                    text += ` · ${this.$t("cpuPercent", [ summary.cpu.toFixed(1) ])}`;
                }
            }
            return this.stack.isManagedByKontama ? text : `${text} · ${this.$t("notManaged")}`;
        },
    },
};
</script>

<style lang="scss" scoped>
.item__git {
    margin-left: 6px;
    font-size: 0.7rem;
    vertical-align: 1px;
}

.item {
    display: flex;
    align-items: center;
    gap: var(--dk-space-3);
    width: 100%;
    min-height: 36px;
    padding: 6px var(--dk-space-3);
    border-radius: var(--dk-radius-sm);
    color: var(--dk-color-text);
    text-decoration: none;
    transition: background-color var(--dk-duration-fast);

    &:hover {
        background-color: var(--dk-color-hover);
    }

    // The open stack: an accent tint, the name in bold
    &.active {
        background-color: color-mix(in srgb, var(--dk-color-accent) 14%, transparent);
        color: var(--dk-color-text-strong);

        .item__name {
            font-weight: 600;
        }

        .item__meta {
            color: var(--dk-color-text);
        }
    }

    &.detailed {
        min-height: 60px;
        border-radius: 0;
        border-bottom: 1px solid var(--dk-color-border);
    }
}

.item__text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    margin-right: auto;
}

.item__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--dk-font-size-md);
    font-weight: 500;

    .detailed & {
        font-size: var(--dk-font-size-base);
    }
}

.item__sub {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.item__meta {
    flex: 0 0 auto;
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    font-variant-numeric: tabular-nums;
}

.item__cpu {
    min-width: 4.5ch;
    text-align: right;
}

.item__chevron {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.dim {
    opacity: 0.6;
}
</style>
