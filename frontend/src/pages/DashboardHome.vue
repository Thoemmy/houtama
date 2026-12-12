<template>
    <div v-if="$route.name === 'DashboardHome'" class="home">
        <header class="home__intro">
            <h1 class="home__greeting">{{ greeting }}</h1>
            <p class="home__summary">{{ summary }}</p>
        </header>

        <!-- Figures -->
        <div class="home__kpis">
            <KpiCard
                :label="$t('stacksRunning')"
                :value="stackCounts.running"
                :unit="`/ ${stackCounts.total}`"
                :percent="percent(stackCounts.running, stackCounts.total)"
                tone="active"
                :sub="$t('exitedInactive', [ stackCounts.exited, stackCounts.inactive ])"
            />
            <KpiCard
                :label="$t('containers')"
                :value="containerCounts ? containerCounts.up : '—'"
                :unit="$t('up')"
                :percent="containerCounts ? percent(containerCounts.up, containerCounts.total) : undefined"
                :sub="containerCounts ? $t('unhealthyStopped', [ containerCounts.unhealthy, containerCounts.stopped ]) : ''"
            />
            <KpiCard
                :label="$t('hostCpu')"
                :value="local ? Math.round(local.cpu.percent) : '—'"
                unit="%"
                :percent="local?.cpu.percent"
                :tone="local && local.cpu.percent >= 85 ? 'warning' : 'accent'"
                :sub="local ? $t('coresLoad', [ local.cpu.cores, local.cpu.load.toFixed(2) ]) : ''"
            />
            <KpiCard
                :label="$t('memory')"
                :value="local ? gigabytes(local.memory.usedBytes) : '—'"
                :unit="local ? `/ ${gigabytes(local.memory.totalBytes)} GB` : ''"
                :percent="local ? percent(local.memory.usedBytes, local.memory.totalBytes) : undefined"
                :tone="local && local.memory.usedBytes / local.memory.totalBytes >= 0.9 ? 'warning' : 'accent'"
                :sub="topMemory ? $t('stackUsesMemory', [ topMemory.stack, gigabytes(topMemory.bytes) ]) : ''"
            />
        </div>

        <!-- Two columns that stack on their own, so a long panel leaves no gap beside it -->
        <div class="home__row">
            <div class="home__col">
                <DashPanel :title="$t('needsAttention')">
                    <template #actions>
                        <span>{{ $t("itemCount", [ attention.length ], attention.length) }}</span>
                        <span aria-hidden="true">·</span>
                        <button type="button" class="home__link" @click="showImages = true">{{ $t("imageUpdates") }}</button>
                    </template>
                    <AttentionList :items="attention" @review="showImages = true" />
                </DashPanel>

                <HealthCard />

                <DockerRunCard v-if="$root.can('editor')" />
            </div>

            <div class="home__col">
                <HostsCard :stack-counts="stacksPerHost" />

                <DashPanel :title="$t('recentActivity')">
                    <template #actions>
                        <router-link to="/logs/activity" class="home__link home__activity-all">{{ $t("activityShowAll") }}</router-link>
                    </template>
                    <ActivityList :entries="activity" :host-name="hostName" />
                </DashPanel>
            </div>
        </div>

        <ImageUpdatesDialog
            v-model="showImages"
            :stacks="stackImages"
            :checking="checkingImages"
            :last-checked="lastChecked"
            :host-name="hostName"
            @check="checkImages"
        />
    </div>
    <router-view />
</template>

<script setup lang="ts">
/**
 * Home: how the stacks and hosts are doing at a glance. Figures for stacks,
 * containers, CPU and memory; what needs attention; container health; the
 * hosts and agents; the docker run converter; and recent activity.
 *
 * Host figures and containers come from hostData.ts (shared with the stack
 * list), activity and image updates from each online host's own events.
 */
import { computed, getCurrentInstance, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import KpiCard from "../components/dashboard/KpiCard.vue";
import DashPanel from "../components/dashboard/DashPanel.vue";
import AttentionList from "../components/dashboard/AttentionList.vue";
import HostsCard from "../components/dashboard/HostsCard.vue";
import HealthCard from "../components/dashboard/HealthCard.vue";
import DockerRunCard from "../components/dashboard/DockerRunCard.vue";
import ActivityList from "../components/dashboard/ActivityList.vue";
import type { ActivityEntry } from "../components/dashboard/ActivityList.vue";
import ImageUpdatesDialog from "../components/dashboard/ImageUpdatesDialog.vue";
import type { AttentionItem } from "../components/dashboard/attention";
import { allStackImages } from "../components/dashboard/images";
import type { ImageUpdateReport } from "../components/dashboard/images";
import { gigabytes, hosts, memoryBytes, onlineEndpoints, releaseHosts, requestAgent, stackContainers, useHosts } from "../components/hostData";
import type { ContainerInfo } from "../components/hostData";
import { EXITED, RUNNING } from "../../../common/util-common";

interface ListStack {
    name: string;
    endpoint?: string;
    status: number;
    isManagedByKontama: boolean;
}

defineProps<{
    /** Passed by the dashboard's router-view; not used here */
    calculatedHeight?: number;
}>();

const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

// Before the watchers below, which read the agents through hostData
useHosts(root);

const stacks = computed<ListStack[]>(() => Object.values(root.completeStackList));

/**
 * Share of a whole, in percent
 * @param part Part
 * @param whole Whole
 * @returns 0–100
 */
function percent(part: number, whole: number): number {
    return whole > 0 ? (part / whole) * 100 : 0;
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
 * Link to a stack's page
 * @param stack Stack
 * @param tab Tab to open
 * @returns Path
 */
function stackUrl(stack: { name: string; endpoint?: string }, tab?: string): string {
    return `/compose/${stack.name}` + (stack.endpoint ? `/${stack.endpoint}` : "") + (tab ? `?tab=${tab}` : "");
}

// Figures
const stackCounts = computed(() => {
    const running = stacks.value.filter(stack => stack.status === RUNNING).length;
    const exited = stacks.value.filter(stack => stack.status === EXITED).length;
    return {
        total: stacks.value.length,
        running,
        exited,
        inactive: stacks.value.length - running - exited,
    };
});

/** Containers of all online hosts, not counting one-off jobs that finished (exit code 0) */
const containerCounts = computed(() => {
    const lists = onlineEndpoints().map(endpoint => hosts[endpoint]?.overview?.containers).filter((list): list is ContainerInfo[] => !!list);
    if (lists.length === 0) {
        return undefined;
    }
    const containers = lists.flat().filter(container => !(container.state === "exited" && container.exitCode === 0));
    const running = containers.filter(container => container.state === "running");
    const unhealthy = running.filter(container => container.health === "unhealthy").length;
    return {
        total: containers.length,
        up: running.length - unhealthy,
        unhealthy,
        stopped: containers.length - running.length,
    };
});

/** This host's CPU and memory */
const local = computed(() => hosts[""]?.overview);

/** The stack on this host that uses the most memory */
const topMemory = computed(() => {
    const data = hosts[""];
    if (!data?.overview || !data.stats) {
        return undefined;
    }
    const byStack = new Map<string, number>();
    for (const container of data.overview.containers) {
        const stat = data.stats[container.name];
        if (container.project && stat) {
            byStack.set(container.project, (byStack.get(container.project) ?? 0) + memoryBytes(stat));
        }
    }
    const [ top ] = [ ...byStack ].sort((a, b) => b[1] - a[1]);
    return top && top[1] > 0 ? {
        stack: top[0],
        bytes: top[1],
    } : undefined;
});

/** Stacks per endpoint, for the hosts card */
const stacksPerHost = computed(() => {
    const counts: Record<string, number> = {};
    for (const stack of stacks.value) {
        counts[stack.endpoint ?? ""] = (counts[stack.endpoint ?? ""] ?? 0) + 1;
    }
    return counts;
});

// Greeting
const greeting = computed(() => {
    const hour = new Date().getHours();
    const key = hour < 5 ? "goodEvening" : hour < 12 ? "goodMorning" : hour < 18 ? "goodAfternoon" : "goodEvening";
    return root.username ? t(`${key}Name`, [ root.username ]) : t(key);
});

/**
 * When a container stopped, from docker's words: "Exited (137) 12 minutes ago" → "12 minutes ago"
 * @param container Container
 * @returns Time, or ""
 */
function stoppedAgo(container: ContainerInfo): string {
    const words = container.status.replace(/^Exited \(-?\d+\)\s*/, "");
    // Docker writes it in English ("12 minutes ago", "About an hour ago"): put it in the app's language
    const match = /^(\d+|an?|about an?|less than an?)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i.exec(words);
    if (!match) {
        return words;
    }
    const n = /^\d+$/.test(match[1]) ? Number(match[1]) : 1;
    const unit = match[2].toLowerCase();
    if (unit === "second") {
        return t("justNow");
    }
    const key = unit === "week" ? "unitDays" : `unit${unit[0].toUpperCase()}${unit.slice(1)}s`;
    return t("timeAgo", [ t(key, [ unit === "week" ? n * 7 : n ]) ]);
}

/**
 * Exit code and time of a stopped container: "exit code 137 · 12 minutes ago"
 * @param container Container
 * @returns Words
 */
function stoppedText(container: ContainerInfo): string {
    const parts = [];
    if (container.exitCode !== undefined) {
        parts.push(t("exitCode", [ container.exitCode ]) + (container.exitCode === 137 ? ` (${t("killed")})` : ""));
    }
    if (stoppedAgo(container)) {
        parts.push(stoppedAgo(container));
    }
    return parts.join(" · ");
}

// Image updates
const imageReports = ref<Record<string, ImageUpdateReport>>({});
const checkingImages = ref(false);
const showImages = ref(false);
const stackImages = computed(() => allStackImages(imageReports.value));

/** Oldest last check among the hosts */
const lastChecked = computed(() => {
    const times = Object.values(imageReports.value).map(report => report.checkedAt);
    if (times.length === 0 || times.includes(null)) {
        return null;
    }
    return (times as string[]).sort()[0];
});

/** Load the last results of each host */
async function loadImageReports() {
    const reports: Record<string, ImageUpdateReport> = {};
    await Promise.all(onlineEndpoints().map(async (endpoint) => {
        const res = await requestAgent(endpoint, "imageUpdates");
        if (res.ok) {
            reports[endpoint] = res.report as ImageUpdateReport;
        }
    }));
    imageReports.value = reports;
}

/** Check all hosts now */
async function checkImages() {
    checkingImages.value = true;
    await Promise.all(onlineEndpoints().map(async (endpoint) => {
        const res = await requestAgent(endpoint, "checkImageUpdates");
        if (res.ok) {
            imageReports.value = {
                ...imageReports.value,
                [endpoint]: res.report as ImageUpdateReport,
            };
        }
    }));
    checkingImages.value = false;
}

// Needs attention
const attention = computed<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    for (const stack of stacks.value) {
        const containers = stackContainers(stack);
        const stopped = containers
            .filter(container => container.state !== "running" && !(container.state === "exited" && container.exitCode === 0))
            .sort((a, b) => (b.exitCode ? 1 : 0) - (a.exitCode ? 1 : 0));

        if (stack.status === EXITED) {
            const first = stopped[0];
            items.push({
                stack: `${stack.endpoint}/${stack.name}`,
                key: `exited:${stack.endpoint}:${stack.name}`,
                kind: "exited",
                title: t("stackExited", [ stack.name ]),
                detail: [ first?.name, first ? stoppedText(first) : "", stack.endpoint ? hostName(stack.endpoint) : "" ].filter(Boolean).join(" · "),
                action: {
                    label: t("viewLogs"),
                    to: stackUrl(stack, "logs"),
                },
            });
        } else if (stack.status === RUNNING) {
            for (const container of containers.filter(c => c.state === "running" && c.health === "unhealthy")) {
                items.push({
                    stack: `${stack.endpoint}/${stack.name}`,
                    key: `unhealthy:${stack.endpoint}:${container.name}`,
                    kind: "unhealthy",
                    title: t("containerUnhealthy", [ container.name ]),
                    detail: [ stack.name, t("healthcheckFailing"), stack.endpoint ? hostName(stack.endpoint) : "" ].filter(Boolean).join(" · "),
                    action: {
                        label: t("openStack"),
                        to: stackUrl(stack),
                    },
                });
            }
            if (stopped.length > 0) {
                items.push({
                    stack: `${stack.endpoint}/${stack.name}`,
                    key: `degraded:${stack.endpoint}:${stack.name}`,
                    kind: "degraded",
                    title: t("stackPartlyRunning", [ stack.name ]),
                    detail: [ `${stopped[0].name} ${stopped[0].state}`, stoppedText(stopped[0]), stopped.length > 1 ? t("andMore", [ stopped.length - 1 ]) : "" ].filter(Boolean).join(" · "),
                    action: {
                        label: t("viewLogs"),
                        to: stackUrl(stack, "logs"),
                    },
                });
            }
        }
    }

    const updates = stackImages.value.filter(item => item.images.some(image => image.status === "update"));
    if (updates.length > 0) {
        items.push({
            key: "updates",
            kind: "updates",
            title: t("imageUpdatesFor", [ updates.length ], updates.length),
            detail: updates.map(item => item.stack).join(", "),
            action: {
                label: t("review"),
                event: "review",
            },
        });
    }

    for (const endpoint of Object.keys(root.agentList)) {
        if (endpoint !== "" && root.agentStatusList[endpoint] === "offline") {
            items.push({
                key: `offline:${endpoint}`,
                kind: "offline",
                title: t("agentIsOffline", [ hostName(endpoint) ]),
                detail: endpoint,
            });
        }
    }
    return items;
});

const summary = computed(() => {
    const stackCount = new Set(attention.value.map(item => item.stack).filter(Boolean)).size;
    const hostCount = Math.max(1, Object.keys(root.agentList).length);
    const hostsText = t("hostCount", [ hostCount ], hostCount);
    return stackCount > 0 ? t("stacksNeedAttention", [ stackCount, hostsText ], stackCount) : t("allStacksFine", [ hostsText ]);
});

// Recent activity
const activity = ref<ActivityEntry[]>([]);
const ACTIVITY_SHOWN = 8;

/** Load the newest entries of every host */
async function loadActivity() {
    const lists = await Promise.all(onlineEndpoints().map(async (endpoint) => {
        const res = await requestAgent(endpoint, "activityList", ACTIVITY_SHOWN);
        return res.ok ? (res.activity as Omit<ActivityEntry, "endpoint">[]).map(entry => ({
            ...entry,
            endpoint,
        })) : [];
    }));
    activity.value = lists.flat().sort((a, b) => b.time.localeCompare(a.time)).slice(0, ACTIVITY_SHOWN);
}

// Refresh: activity every 30 s and soon after a stack changes; image results every 5 min
let activityTimer: ReturnType<typeof setInterval> | undefined;
let imageTimer: ReturnType<typeof setInterval> | undefined;
let changeTimer: ReturnType<typeof setTimeout> | undefined;

watch(() => root.completeStackList, () => {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(loadActivity, 1500);
});

// Agents that come online later
watch(() => JSON.stringify(onlineEndpoints()), () => {
    loadActivity();
    loadImageReports();
});

onMounted(() => {
    loadActivity();
    loadImageReports();
    activityTimer = setInterval(loadActivity, 30_000);
    imageTimer = setInterval(loadImageReports, 5 * 60_000);
});

onBeforeUnmount(() => {
    releaseHosts();
    clearInterval(activityTimer);
    clearInterval(imageTimer);
    clearTimeout(changeTimer);
});
</script>

<style scoped lang="scss">
.home {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-6);
}

.home__greeting {
    margin: 0 0 var(--dk-space-1);
    color: var(--dk-color-text-strong);
    font-size: 24px;
    font-weight: 650;
    letter-spacing: -0.01em;
}

.home__summary {
    margin: 0;
    color: var(--dk-color-text-muted);
}

.home__kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--dk-space-4);
}

.home__row {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    align-items: start;
    gap: var(--dk-space-4);
}

.home__col {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-4);
    min-width: 0;
}

.home__link {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--dk-color-accent-text);
    font-size: inherit;

    &:hover {
        text-decoration: underline;
    }
}

@media (max-width: 991.98px) {
    .home__kpis {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .home__row {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 575.98px) {
    .home {
        gap: var(--dk-space-4);
    }

    .home__greeting {
        font-size: 20px;
    }

    .home__kpis {
        gap: var(--dk-space-3);
    }
}
</style>
