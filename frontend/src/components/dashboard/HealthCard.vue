<template>
    <DashPanel :title="$t('containerHealth')" class="health">
        <template #actions>
            <span v-if="loaded" class="health__issues" :class="{ 'health__issues--bad': problems.length > 0 }">
                {{ problems.length > 0 ? $t("healthProblemCount", [ problems.length ], problems.length) : $t("healthAllFine") }}
            </span>
        </template>

        <!-- Healthcheck states of the running containers -->
        <div v-if="loaded && checks.total > 0" class="health__checks">
            <div class="health__bar" role="img" :aria-label="checksLabel">
                <span v-for="part in checkParts" :key="part.key" class="health__seg" :class="`health__seg--${part.key}`" :style="{ flexGrow: part.count }" />
            </div>
            <ul class="health__legend">
                <li v-for="part in checkLegend" :key="part.key" :data-check="part.key">
                    <span class="health__dot" :class="`health__seg--${part.key}`" aria-hidden="true" />
                    <strong>{{ part.count }}</strong> {{ $t(`healthcheck_${part.key}`) }}
                </li>
            </ul>
        </div>

        <ul v-if="problems.length > 0" class="health__list">
            <li v-for="item in problems" :key="`${item.endpoint}/${item.name}`" class="health__item" :data-container="item.name">
                <div class="health__head">
                    <span class="health__name">{{ item.name }}</span>
                    <router-link v-if="item.project" :to="stackUrl(item)" class="health__stack">{{ item.project }}</router-link>
                    <span v-if="showHosts" class="health__host">{{ hostName(item.endpoint) }}</span>
                    <DkButton v-if="item.project" size="sm" class="health__logs" :to="stackUrl(item, 'logs')">{{ $t("viewLogs") }}</DkButton>
                </div>

                <div v-for="issue in item.issues" :key="issue" class="health__issue" :data-issue="issue">
                    <font-awesome-icon :icon="ICONS[issue]" class="health__icon" :class="`health__icon--${issue}`" aria-hidden="true" />
                    <div class="health__what">
                        <template v-if="issue === 'unhealthy'">
                            <span>{{ item.failingStreak > 1 ? $t("healthUnhealthyStreak", [ item.failingStreak ]) : $t("healthUnhealthy") }}</span>
                            <code v-if="item.healthOutput" class="health__output" :title="item.healthOutput">{{ item.healthOutput }}</code>
                        </template>
                        <span v-else-if="issue === 'restarts'">
                            {{ $t("healthRestarts", [ item.restartsLastHour ], item.restartsLastHour) }}
                            <span v-if="item.state === 'restarting'" class="health__muted">· {{ $t("healthRestartingNow") }}</span>
                        </span>
                        <template v-else-if="issue === 'memory' && item.memoryBytes !== undefined">
                            <span>{{ $t("healthMemory", [ formatBytes(item.memoryBytes), formatBytes(item.memoryLimit), memoryPercent(item) ]) }}</span>
                            <span class="health__meter" aria-hidden="true"><span :style="{ width: `${Math.min(100, memoryPercent(item))}%` }" /></span>
                        </template>
                    </div>
                </div>
            </li>
        </ul>
        <p v-else-if="loaded" class="health__empty">
            <font-awesome-icon icon="check-circle" aria-hidden="true" />
            {{ $t("healthNothing") }}
        </p>
        <p v-else class="health__empty health__empty--loading">{{ $t("loading") }}</p>

        <p class="health__rules">{{ $t("healthRules", [ thresholds.restarts, Math.round(thresholds.memory * 100) ]) }}</p>
    </DashPanel>
</template>

<script setup lang="ts">
/**
 * How the containers are doing, on the home dashboard: healthcheck states,
 * containers that keep restarting, and containers near their memory limit,
 * from each online host's containerHealth. Fixed thresholds, set on the
 * host; only shown here, no notifications.
 */
import { computed, getCurrentInstance, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import DashPanel from "./DashPanel.vue";
import DkButton from "../ui/DkButton.vue";
import { onlineEndpoints, requestAgent } from "../hostData";
import { formatBytes } from "../stack/stackDetails";

type Issue = "unhealthy" | "restarts" | "memory";

interface ContainerHealth {
    name: string;
    project: string;
    service: string;
    state: string;
    health: string;
    healthOutput: string;
    failingStreak: number;
    restartsLastHour: number;
    restartCount: number;
    memoryBytes?: number;
    memoryLimit: number;
    issues: Issue[];
}

interface HealthReport {
    containers: ContainerHealth[];
    healthchecks: Record<"healthy" | "unhealthy" | "starting" | "none", number>;
    thresholds: { restarts: number; memory: number };
    checkedAt: string;
}

const ICONS: Record<Issue, string> = {
    unhealthy: "heart-pulse",
    restarts: "rotate",
    memory: "memory",
};

const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const reports = ref<Record<string, HealthReport>>({});
const loaded = ref(false);

/** Containers with a problem, of all hosts */
const problems = computed(() => Object.entries(reports.value)
    .flatMap(([ endpoint, report ]) => report.containers.filter(item => item.issues.length > 0).map(item => ({
        ...item,
        endpoint,
    })))
    .sort((a, b) => b.issues.length - a.issues.length || a.name.localeCompare(b.name)));

const thresholds = computed(() => Object.values(reports.value)[0]?.thresholds ?? {
    restarts: 3,
    memory: 0.9,
});

const checks = computed(() => {
    const sum = {
        healthy: 0,
        unhealthy: 0,
        starting: 0,
        none: 0,
    };
    for (const report of Object.values(reports.value)) {
        for (const key of Object.keys(sum) as (keyof typeof sum)[]) {
            sum[key] += report.healthchecks[key] ?? 0;
        }
    }
    return {
        ...sum,
        total: sum.healthy + sum.unhealthy + sum.starting + sum.none,
    };
});

const ORDER = [ "healthy", "starting", "unhealthy", "none" ] as const;
const checkParts = computed(() => ORDER.map(key => ({
    key,
    count: checks.value[key],
})).filter(part => part.count > 0));
// The legend always names healthy, unhealthy and "no healthcheck"; starting only when there is one
const checkLegend = computed(() => ORDER.map(key => ({
    key,
    count: checks.value[key],
})).filter(part => part.key !== "starting" || part.count > 0));
const checksLabel = computed(() => checkLegend.value.map(part => `${part.count} ${t(`healthcheck_${part.key}`)}`).join(", "));

const showHosts = computed(() => Object.keys(reports.value).length > 1);

/**
 * Share of the memory limit in use
 * @param item Container
 * @returns Percent, rounded
 */
function memoryPercent(item: ContainerHealth): number {
    return item.memoryLimit > 0 && item.memoryBytes !== undefined ? Math.round(item.memoryBytes / item.memoryLimit * 100) : 0;
}

/**
 * Display name of a host
 * @param endpoint Endpoint, "" for this host
 * @returns Name
 */
function hostName(endpoint: string): string {
    return endpoint ? root.endpointDisplayFunction(endpoint) : t("thisHost");
}

/**
 * Link to a container's stack
 * @param item Container
 * @param tab Tab to open
 * @returns Path
 */
function stackUrl(item: { project: string; endpoint: string }, tab?: string): string {
    return `/compose/${item.project}` + (item.endpoint ? `/${item.endpoint}` : "") + (tab ? `?tab=${tab}` : "");
}

/** Ask every online host */
async function load() {
    const next: Record<string, HealthReport> = {};
    await Promise.all(onlineEndpoints().map(async (endpoint) => {
        const res = await requestAgent(endpoint, "containerHealth");
        if (res.ok) {
            next[endpoint] = res.report as HealthReport;
        }
    }));
    reports.value = next;
    loaded.value = true;
}

let timer: ReturnType<typeof setInterval> | undefined;

watch(() => JSON.stringify(onlineEndpoints()), load);

onMounted(() => {
    load();
    timer = setInterval(load, 30_000);
});

onBeforeUnmount(() => clearInterval(timer));
</script>

<style scoped lang="scss">
.health__issues {
    color: var(--dk-color-text-muted);
}

.health__issues--bad {
    color: var(--dk-color-status-warning);
    font-weight: 600;
}

.health__checks {
    padding: var(--dk-space-3) var(--dk-space-4);
    border-bottom: 1px solid var(--dk-color-border);
}

.health__bar {
    display: flex;
    gap: 2px;
    height: 8px;
    overflow: hidden;
    border-radius: 999px;
}

.health__seg {
    flex-basis: 0;
    min-width: 4px;
}

.health__seg--healthy {
    background: var(--dk-color-status-active);
}

.health__seg--starting {
    background: var(--dk-color-status-warning);
}

.health__seg--unhealthy {
    background: var(--dk-color-status-exited);
}

.health__seg--none {
    background: color-mix(in srgb, var(--dk-color-text-muted) 45%, transparent);
}

.health__legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-1) var(--dk-space-4);
    margin: var(--dk-space-2) 0 0;
    padding: 0;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    list-style: none;

    strong {
        color: var(--dk-color-text-strong);
    }
}

.health__dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 2px;
    border-radius: 50%;
}

.health__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.health__item {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-2);
    padding: var(--dk-space-3) var(--dk-space-4);

    & + & {
        border-top: 1px solid var(--dk-color-border);
    }
}

.health__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-1) var(--dk-space-2);
}

.health__name {
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    font-weight: 600;
    word-break: break-all;
}

.health__stack,
.health__host {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.health__stack {
    text-decoration: underline;
    text-decoration-color: var(--dk-color-border-strong);
    text-underline-offset: 2px;

    &:hover {
        color: var(--dk-color-text-strong);
    }
}

.health__logs {
    margin-left: auto;
}

.health__issue {
    display: flex;
    align-items: flex-start;
    gap: var(--dk-space-2);
    font-size: var(--dk-font-size-sm);
}

.health__icon {
    flex: 0 0 auto;
    width: 1rem;
    margin-top: 3px;
}

.health__icon--unhealthy {
    color: var(--dk-color-status-exited);
}

.health__icon--restarts,
.health__icon--memory {
    color: var(--dk-color-status-warning);
}

.health__what {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--dk-space-1);
    min-width: 0;
    color: var(--dk-color-text);
}

.health__output {
    display: block;
    overflow: hidden;
    padding: var(--dk-space-1) var(--dk-space-2);
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-surface-sunken);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.health__muted {
    color: var(--dk-color-text-muted);
}

.health__meter {
    display: block;
    max-width: 16rem;
    height: 6px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--dk-color-border);

    span {
        display: block;
        height: 100%;
        background: var(--dk-color-status-warning);
    }
}

.health__empty {
    display: flex;
    align-items: center;
    gap: var(--dk-space-2);
    margin: 0;
    padding: var(--dk-space-4);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);

    svg {
        color: var(--dk-color-status-active);
    }
}

.health__rules {
    margin: 0;
    padding: var(--dk-space-2) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}
</style>
