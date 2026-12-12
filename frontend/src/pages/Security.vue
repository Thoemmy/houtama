<template>
    <div class="security-page">
        <header class="security-page__head">
            <h1 class="dk-page-title security-page__title">{{ $t("Security") }}</h1>
            <HostPicker />
            <span class="security-page__spacer" />
            <span v-if="overview?.enabled" class="security-page__feeds" :class="{ 'security-page__feeds--error': !!overview.feeds.error }" :title="overview.feeds.error ?? ''">
                <font-awesome-icon v-if="overview.feeds.error" icon="triangle-exclamation" aria-hidden="true" />
                {{ feedsText }}
            </span>
            <DkButton
                v-if="overview?.enabled && $root.can('editor')"
                id="security-scan-all"
                size="sm"
                variant="outline-neutral"
                icon="rotate"
                :loading="scanStarting || scansBusy"
                :disabled="scanStarting || scansBusy"
                @click="scanAll"
            >
                {{ scansBusy ? $t("scanProgress", [ scanRemaining ]) : $t("scanAll") }}
            </DkButton>
        </header>

        <p v-if="error" class="dk-panel dk-panel__empty">{{ error }}</p>
        <p v-else-if="!overview" class="dk-panel dk-panel__empty">{{ $t("loading") }}</p>

        <!-- Scans off: nothing to show -->
        <section v-else-if="!overview.enabled" class="dk-panel security-empty">
            <font-awesome-icon icon="shield-halved" class="security-empty__icon" aria-hidden="true" />
            <h2 class="security-empty__title">{{ $t("securityOffTitle") }}</h2>
            <p class="security-empty__text">{{ $t("securityOffText") }}</p>
            <router-link :to="settingsLink" class="btn btn-sm btn-primary">{{ $t("securityTurnOn") }}</router-link>
        </section>

        <!-- On, but nothing scanned yet -->
        <section v-else-if="overview.imagesScanned === 0" class="dk-panel security-empty">
            <font-awesome-icon icon="shield-halved" class="security-empty__icon" aria-hidden="true" />
            <h2 class="security-empty__title">{{ $t("securityNoScansTitle") }}</h2>
            <p class="security-empty__text">{{ scansBusy ? $t("scanProgress", [ scanRemaining ]) : $t("securityNoScansText", [ overview.imagesTotal ]) }}</p>
        </section>

        <template v-else>
            <!-- Posture: the score, one sentence, findings per severity -->
            <section class="dk-panel security-posture" aria-labelledby="security-posture-title">
                <div class="security-score" :class="`security-score--${scoreTone(overview.priority)}`">
                    <svg viewBox="0 0 100 100" class="security-score__ring" aria-hidden="true">
                        <circle cx="50" cy="50" r="42" class="security-score__track" />
                        <circle cx="50" cy="50" r="42" class="security-score__value" :stroke-dasharray="`${overview.priority * 2.639} 263.9`" />
                    </svg>
                    <div class="security-score__text">
                        <span class="security-score__number">{{ overview.priority }}</span>
                        <span class="security-score__label">{{ $t("securityPriority") }}</span>
                    </div>
                </div>
                <div class="security-posture__body">
                    <h2 id="security-posture-title" class="security-posture__headline">{{ headline }}</h2>
                    <p class="security-posture__sub">
                        {{ $t("securityPostureSub", [ totalVulns, overview.imagesScanned ]) }}<template v-if="overview.lastScan"> · {{ $t("scanScannedAgo", [ ago(overview.lastScan) ]) }}</template>
                    </p>
                    <div v-if="totalVulns > 0" class="security-bar" role="img" :aria-label="barLabel">
                        <span
                            v-for="s in barSeverities"
                            :key="s"
                            class="security-bar__part"
                            :class="`security-bar__part--${s}`"
                            :style="{ flexGrow: overview.counts[s] }"
                        />
                    </div>
                    <ul v-if="totalVulns > 0" class="security-legend">
                        <li v-for="s in barSeverities" :key="s">
                            <span class="security-legend__swatch" :class="`security-bar__part--${s}`" aria-hidden="true" />
                            {{ $t(`severity_${s}`) }} <strong>{{ overview.counts[s] }}</strong>
                        </li>
                    </ul>
                </div>
            </section>

            <!-- Key figures; each opens the matching list -->
            <div class="security-kpis">
                <button
                    v-for="kpi in kpis"
                    :key="kpi.key"
                    type="button"
                    class="security-kpi"
                    :class="[ `security-kpi--${kpi.key}`, { 'security-kpi--alert': kpi.alert } ]"
                    :disabled="!kpi.filter"
                    @click="kpi.filter && openList(kpi.filter)"
                >
                    <span class="security-kpi__value">{{ kpi.value }}</span>
                    <span class="security-kpi__label">{{ kpi.label }}</span>
                    <span class="security-kpi__hint">{{ kpi.hint }}</span>
                </button>
            </div>

            <PageTabs v-model="tab" :tabs="tabs" id-prefix="security" :aria-label="$t('securitySections')" />

            <!-- Overview: what to fix first -->
            <div v-if="tab === 'overview'" id="security-panel-overview" role="tabpanel" aria-labelledby="security-tab-overview" class="security-overview">
                <section class="dk-panel" aria-labelledby="security-top-title">
                    <header class="dk-panel__head">
                        <h2 id="security-top-title" class="dk-panel__title">{{ $t("securityFixFirst") }}</h2>
                        <button v-if="overview.vulns.length > top.length" type="button" class="security-link dk-panel__hint" @click="openList({})">{{ $t("securityAllVulns", [ overview.vulns.length ]) }}</button>
                    </header>
                    <p v-if="top.length === 0" class="dk-panel__empty">{{ $t("scanNoFindings") }}</p>
                    <ol v-else class="security-top">
                        <li v-for="v in top" :key="v.id" class="security-top__item" :data-cve="v.id">
                            <span class="security-pill" :class="`security-pill--${scoreTone(v.score)}`" :title="$t('securityScoreHint')">{{ v.score }}</span>
                            <div class="security-top__main">
                                <div class="security-top__line">
                                    <a :href="v.url || cveUrl(v.id)" target="_blank" rel="noopener noreferrer" class="security-cve">{{ v.id }}</a>
                                    <span class="security-sev" :class="`security-sev--${v.severity}`">{{ $t(`severity_${v.severity}`) }}<span v-if="v.cvss" class="security-sev__cvss">{{ v.cvss.toFixed(1) }}</span></span>
                                    <ThreatTags :vuln="v" />
                                </div>
                                <div v-if="v.title" class="security-top__title">{{ v.title }}</div>
                                <div class="security-top__meta">
                                    <span class="security-mono">{{ v.packages[0]?.pkg }}</span>
                                    <span v-if="v.packages[0]?.fixed" class="security-fix">{{ v.packages[0].installed }} → {{ v.packages[0].fixed }}</span>
                                    <span v-else class="security-muted">{{ $t("securityNoFix") }}</span>
                                    <span v-if="v.packages.length > 1" class="security-muted">+{{ v.packages.length - 1 }}</span>
                                    <span class="security-muted">· {{ $t("securityInImages", [ v.images.length ], v.images.length) }}</span>
                                </div>
                            </div>
                        </li>
                    </ol>
                </section>

                <section class="dk-panel" aria-labelledby="security-images-title">
                    <header class="dk-panel__head">
                        <h2 id="security-images-title" class="dk-panel__title">{{ $t("securityImages") }} <span class="dk-panel__count">{{ overview.images.length }}</span></h2>
                    </header>
                    <ul class="security-images">
                        <li v-for="img in shownImages" :key="img.id">
                            <button type="button" class="security-image" :data-image="img.ref" @click="openImage(img)">
                                <span class="security-pill security-pill--sm" :class="`security-pill--${img.total > 0 ? scoreTone(img.score) : 'clean'}`">{{ img.total > 0 ? img.score : "✓" }}</span>
                                <span class="security-image__main">
                                    <span class="security-image__ref">{{ img.ref }}</span>
                                    <span class="security-image__meta">
                                        <VulnBadges :counts="img.counts" compact />
                                        <span v-if="img.kev > 0" class="security-image__kev"><font-awesome-icon icon="bolt" aria-hidden="true" /> {{ $t("securityKevCount", [ img.kev ], img.kev) }}</span>
                                        <span v-if="img.running > 0" class="security-muted">{{ $t("securityRunningCount", [ img.running ], img.running) }}</span>
                                    </span>
                                </span>
                                <font-awesome-icon icon="chevron-right" class="security-image__chevron" aria-hidden="true" />
                            </button>
                        </li>
                    </ul>
                    <button v-if="overview.images.length > imageLimit" type="button" class="security-more" @click="imageLimit += 10">{{ $t("scanShowMore", [ Math.min(10, overview.images.length - imageLimit) ]) }}</button>
                </section>
            </div>

            <!-- All vulnerabilities -->
            <section v-else-if="tab === 'vulns'" id="security-panel-vulns" role="tabpanel" aria-labelledby="security-tab-vulns" class="dk-panel">
                <header class="dk-panel__head security-toolbar">
                    <div class="security-chips" role="group" :aria-label="$t('scanSeverityFilter')">
                        <button
                            v-for="s in presentSeverities"
                            :key="s"
                            type="button"
                            class="security-chip"
                            :class="{ active: severities.has(s) }"
                            :aria-pressed="severities.has(s)"
                            @click="toggleSeverity(s)"
                        >
                            <span class="security-legend__swatch" :class="`security-bar__part--${s}`" aria-hidden="true" />
                            {{ $t(`severity_${s}`) }} · {{ overview.counts[s] }}
                        </button>
                    </div>
                    <div class="security-chips" role="group" :aria-label="$t('securityThreatFilter')">
                        <button v-for="f in flagFilters" :key="f" type="button" class="security-chip" :class="[ `security-chip--${f}`, { active: flags[f] } ]" :aria-pressed="flags[f]" @click="flags[f] = !flags[f]">
                            {{ $t(`securityFilter_${f}`) }}
                        </button>
                    </div>
                    <div class="security-toolbar__row">
                        <div class="security-search">
                            <font-awesome-icon icon="search" class="security-search__icon" aria-hidden="true" />
                            <input v-model="search" type="search" class="form-control form-control-sm" :placeholder="$t('securitySearch')" :aria-label="$t('securitySearch')">
                        </div>
                        <label class="security-sort">
                            <span class="security-muted">{{ $t("securitySortBy") }}</span>
                            <select v-model="sort" class="form-select form-select-sm">
                                <option v-for="s in SORTS" :key="s" :value="s">{{ $t(`securitySort_${s}`) }}</option>
                            </select>
                        </label>
                    </div>
                </header>

                <p v-if="filtered.length === 0" class="dk-panel__empty">{{ overview.vulns.length === 0 ? $t("scanNoFindings") : $t("scanNoMatching") }}</p>
                <template v-else>
                    <p class="security-count">{{ $t("securityShownCount", [ filtered.length ], filtered.length) }}</p>
                    <ul class="security-vulns">
                        <li v-for="v in pageItems" :key="v.id" class="security-vuln" :class="{ open: expanded.has(v.id) }" :data-cve="v.id">
                            <button type="button" class="security-vuln__row" :aria-expanded="expanded.has(v.id)" @click="toggleExpanded(v.id)">
                                <span class="security-pill security-pill--sm" :class="`security-pill--${scoreTone(v.score)}`">{{ v.score }}</span>
                                <span class="security-vuln__id">
                                    <span class="security-cve-text">{{ v.id }}</span>
                                    <span class="security-sev" :class="`security-sev--${v.severity}`">{{ $t(`severity_${v.severity}`) }}<span v-if="v.cvss" class="security-sev__cvss">{{ v.cvss.toFixed(1) }}</span></span>
                                </span>
                                <span class="security-vuln__pkg">
                                    <span class="security-mono">{{ v.packages[0]?.pkg }}</span><span v-if="v.packages.length > 1" class="security-muted"> +{{ v.packages.length - 1 }}</span>
                                    <span class="security-vuln__title">{{ v.title }}</span>
                                </span>
                                <span class="security-vuln__tags"><ThreatTags :vuln="v" show-fixable /></span>
                                <span class="security-vuln__images security-muted">{{ $t("securityInImages", [ v.images.length ], v.images.length) }}</span>
                                <font-awesome-icon icon="chevron-down" class="security-vuln__chevron" aria-hidden="true" />
                            </button>
                            <div v-if="expanded.has(v.id)" class="security-vuln__details">
                                <dl class="security-facts">
                                    <div>
                                        <dt>{{ $t("securityPriority") }}</dt>
                                        <dd>{{ v.score }} / 100</dd>
                                    </div>
                                    <div>
                                        <dt>CVSS</dt>
                                        <dd>{{ v.cvss ? v.cvss.toFixed(1) : "—" }}</dd>
                                    </div>
                                    <div>
                                        <dt>{{ $t("threatEpss") }}</dt>
                                        <dd>{{ v.epss !== undefined ? epssText(v.epss) : "—" }}</dd>
                                    </div>
                                    <div>
                                        <dt>{{ $t("threatKev") }}</dt>
                                        <dd>
                                            <template v-if="v.kev">{{ v.kevDue ? $t("securityKevDue", [ v.kevDue ]) : $t("securityYes") }}</template>
                                            <template v-else>{{ $t("securityNo") }}</template>
                                        </dd>
                                    </div>
                                </dl>
                                <table class="security-packages">
                                    <thead>
                                        <tr>
                                            <th scope="col">{{ $t("scanPackage") }}</th>
                                            <th scope="col">{{ $t("scanInstalled") }}</th>
                                            <th scope="col">{{ $t("scanFixedIn") }}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr v-for="p in v.packages" :key="p.pkg + p.installed">
                                            <td class="security-mono">{{ p.pkg }}</td>
                                            <td class="security-mono">{{ p.installed }}</td>
                                            <td class="security-mono">{{ p.fixed || "—" }}</td>
                                        </tr>
                                    </tbody>
                                </table>
                                <div class="security-vuln__in">
                                    <span class="security-muted">{{ $t("securityAffects") }}</span>
                                    <button v-for="imageRef in v.images" :key="imageRef" type="button" class="security-image-chip" @click="openImageByRef(imageRef)">{{ imageRef }}</button>
                                </div>
                                <a :href="v.url || cveUrl(v.id)" target="_blank" rel="noopener noreferrer" class="security-link">
                                    {{ $t("securityDetails") }} <font-awesome-icon icon="external-link-square-alt" aria-hidden="true" />
                                </a>
                            </div>
                        </li>
                    </ul>
                    <button v-if="filtered.length > limit" type="button" class="security-more" @click="limit += PAGE">{{ $t("scanShowMore", [ Math.min(PAGE, filtered.length - limit) ]) }}</button>
                </template>
            </section>

            <!-- Packages of all scanned images, on every host -->
            <section v-else id="security-panel-packages" role="tabpanel" aria-labelledby="security-tab-packages" class="dk-panel">
                <header class="dk-panel__head security-toolbar">
                    <div class="security-toolbar__row">
                        <div class="security-search security-search--wide">
                            <font-awesome-icon icon="search" class="security-search__icon" aria-hidden="true" />
                            <input id="package-search" v-model="pkgQuery" type="search" class="form-control form-control-sm" :placeholder="$t('sbomSearch')" :aria-label="$t('sbomSearch')">
                        </div>
                        <span class="security-muted security-toolbar__hint">{{ hostCount > 1 ? $t("sbomSearchHostsHint", [ hostCount ]) : $t("sbomSearchHint") }}</span>
                    </div>
                </header>
                <p v-if="!pkgQuery.trim()" class="dk-panel__empty">{{ $t("sbomSearchEmpty") }}</p>
                <p v-else-if="pkgSearching && pkgResults.length === 0" class="dk-panel__empty">{{ $t("loading") }}</p>
                <p v-else-if="pkgResults.length === 0" class="dk-panel__empty">{{ $t("sbomNoMatch") }}</p>
                <template v-else>
                    <p class="security-count">
                        {{ $t("sbomMatchCount", [ pkgResults.length, pkgImageCount ], pkgResults.length) }}<template v-if="pkgMore"> · {{ $t("sbomMore") }}</template>
                        <template v-if="pkgFailed.length > 0"> · {{ $t("sbomHostsFailed", [ pkgFailed.join(", ") ]) }}</template>
                    </p>
                    <table class="security-pkgs">
                        <thead>
                            <tr>
                                <th scope="col">{{ $t("scanPackage") }}</th>
                                <th scope="col">{{ $t("sbomVersion") }}</th>
                                <th scope="col" class="security-pkgs__optional">{{ $t("sbomType") }}</th>
                                <th scope="col" class="security-pkgs__optional">{{ $t("sbomLicenses") }}</th>
                                <th scope="col">{{ $t("images") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="m in pkgResults" :key="`${m.endpoint} ${m.type} ${m.name} ${m.version}`" class="security-pkg">
                                <td>
                                    <span class="security-mono security-pkgs__name">{{ m.name }}</span>
                                    <span v-if="m.purl" class="security-pkgs__purl">{{ m.purl }}</span>
                                </td>
                                <td class="security-mono">{{ m.version || "–" }}</td>
                                <td class="security-pkgs__optional">{{ m.type }}</td>
                                <td class="security-pkgs__optional security-muted">{{ m.licenses || "–" }}</td>
                                <td>
                                    <span class="security-pkgs__images">
                                        <span v-if="hostCount > 1" class="security-pkgs__host">{{ hostName(m.endpoint) }}</span>
                                        <button v-for="img in m.images" :key="img.id" type="button" class="security-image-chip" @click="dialog = { id: img.id, ref: img.ref, endpoint: m.endpoint }">{{ img.ref }}</button>
                                    </span>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </template>
            </section>
        </template>

        <ScanDialog
            v-if="dialog"
            :endpoint="dialog.endpoint"
            :image-id="dialog.id"
            :name="dialog.ref"
            :rescanning="dialog.endpoint === endpoint && isQueued(dialog.id)"
            @rescan="dialog && scan([ dialog.id ], dialog.endpoint)"
            @close="dialog = null"
        />
    </div>
</template>

<script setup lang="ts">
/**
 * All vulnerabilities of a host's images in one place, ranked by what to fix
 * first: severity, known exploitation (CISA KEV), the likelihood of it
 * (FIRST EPSS) and whether a running container uses the image.
 */
import { computed, getCurrentInstance, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import HostPicker, { hostFromRoute } from "../components/HostPicker.vue";
import PageTabs from "../components/PageTabs.vue";
import ScanDialog from "../components/scans/ScanDialog.vue";
import ThreatTags from "../components/scans/ThreatTags.vue";
import VulnBadges from "../components/scans/VulnBadges.vue";
import { LIKELY_EPSS, SEVERITIES, epssText, scoreTone, totalFindings } from "../components/scans/scans";
import type { ImageEntry, ScanStatus, SecurityOverview, Severity, VulnEntry } from "../components/scans/scans";
import { ago } from "../components/volumes/volumes";
import type { PackageMatch } from "../components/scans/scans";

type Flag = "kev" | "likely" | "running" | "fixable";
type Sort = "priority" | "cvss" | "epss" | "images" | "id";

const SORTS: Sort[] = [ "priority", "cvss", "epss", "images", "id" ];
const PAGE = 100;

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const endpoint = computed(() => hostFromRoute(route.query.host));
const settingsLink = computed(() => ({ path: "/settings/scans",
    query: endpoint.value ? { host: endpoint.value } : {} }));

const overview = ref<SecurityOverview | null>(null);
const status = ref<ScanStatus | null>(null);
const error = ref("");
const scanStarting = ref(false);
const dialog = ref<{ id: string; ref: string; endpoint: string } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

const scanRemaining = computed(() => (status.value?.queued.length ?? 0) + (status.value?.scanning ? 1 : 0));
const scansBusy = computed(() => scanRemaining.value > 0);
const isQueued = (id: string) => status.value?.scanning === id || !!status.value?.queued.includes(id);

/** Load the overview and the queue; again every 3 s while scans run, else every 5 min */
function load() {
    clearTimeout(timer);
    const key = endpoint.value;
    root.emitAgent(key, "scanStatus", (res: { ok: boolean; status?: ScanStatus }) => {
        if (key === endpoint.value && res.ok) {
            status.value = res.status ?? null;
        }
    });
    root.emitAgent(key, "securityOverview", (res: { ok: boolean; msg?: string; overview?: SecurityOverview }) => {
        if (key !== endpoint.value) {
            return;
        }
        if (res.ok && res.overview) {
            overview.value = res.overview;
            error.value = "";
        } else {
            error.value = res.msg ?? t("loadFailed");
        }
        timer = setTimeout(load, scansBusy.value ? 3000 : 5 * 60 * 1000);
    });
}

watch(endpoint, () => {
    overview.value = null;
    status.value = null;
    dialog.value = null;
    error.value = "";
    load();
}, { immediate: true });
// Poll quickly as soon as a scan starts
watch(scansBusy, (busy) => {
    if (busy) {
        clearTimeout(timer);
        timer = setTimeout(load, 3000);
    }
});
onBeforeUnmount(() => clearTimeout(timer));

/**
 * Queue images for a scan
 * @param ids Image IDs, or "all"
 * @param host Host, this page's by default
 */
function scan(ids: string[] | "all", host = endpoint.value) {
    scanStarting.value = true;
    root.emitAgent(host, "scanImages", ids, (res: { ok: boolean; msg?: string; msgi18n?: boolean; queued?: number; status?: ScanStatus }) => {
        scanStarting.value = false;
        if (res.ok && res.status) {
            if (host === endpoint.value) {
                status.value = res.status;
            }
            if (ids === "all") {
                root.toastSuccess(t("scanQueuedCount", [ res.queued ?? 0 ], res.queued ?? 0));
            }
        } else {
            root.toastRes(res);
        }
    });
}
const scanAll = () => scan("all");

// Posture
const totalVulns = computed(() => overview.value ? totalFindings(overview.value.counts) : 0);
const barSeverities = computed(() => SEVERITIES.filter(s => (overview.value?.counts[s] ?? 0) > 0));
const barLabel = computed(() => barSeverities.value.map(s => `${t(`severity_${s}`)}: ${overview.value?.counts[s]}`).join(", "));
const headline = computed(() => {
    const o = overview.value;
    if (!o || totalVulns.value === 0) {
        return t("securityHeadlineClean");
    }
    if (o.knownExploited > 0) {
        return t("securityHeadlineKev", [ o.knownExploited ], o.knownExploited);
    }
    if (o.runningCriticalHigh > 0) {
        return t("securityHeadlineRunning", [ o.runningCriticalHigh ], o.runningCriticalHigh);
    }
    if (o.counts.critical + o.counts.high > 0) {
        return t("securityHeadlineSevere", [ o.counts.critical + o.counts.high ], o.counts.critical + o.counts.high);
    }
    return t("securityHeadlineMinor");
});

const feedsText = computed(() => {
    const feeds = overview.value?.feeds;
    if (!feeds) {
        return "";
    }
    if (feeds.error && !feeds.kevUpdated) {
        return t("securityFeedsFailed");
    }
    if (!feeds.kevUpdated) {
        return t("securityFeedsPending");
    }
    return t("securityFeedsUpdated", [ ago(feeds.kevUpdated) ]);
});

interface ListFilter {
    flag?: Flag;
    severities?: Severity[];
}

const kpis = computed(() => {
    const o = overview.value;
    if (!o) {
        return [];
    }
    return [
        {
            key: "kev",
            value: o.knownExploited,
            label: t("securityKpiKev"),
            hint: o.overdueKev > 0 ? t("securityKpiOverdue", [ o.overdueKev ]) : t("securityKpiKevHint"),
            alert: o.knownExploited > 0,
            filter: { flag: "kev" } as ListFilter,
        },
        {
            key: "likely",
            value: o.likelyExploited,
            label: t("securityKpiLikely"),
            hint: t("securityKpiLikelyHint", [ Math.round(LIKELY_EPSS * 100) ]),
            alert: o.likelyExploited > 0,
            filter: { flag: "likely" } as ListFilter,
        },
        {
            key: "running",
            value: o.runningCriticalHigh,
            label: t("securityKpiRunning"),
            hint: t("securityKpiRunningHint", [ o.runningTotal ]),
            alert: o.runningCriticalHigh > 0,
            filter: { flag: "running",
                severities: [ "critical", "high" ] } as ListFilter,
        },
        {
            key: "fixable",
            value: o.vulns.filter(v => v.fixable).length,
            label: t("securityKpiFixable"),
            hint: t("securityKpiFixableHint"),
            alert: false,
            filter: { flag: "fixable" } as ListFilter,
        },
        {
            key: "images",
            value: `${o.imagesScanned}/${o.imagesTotal}`,
            label: t("securityKpiImages"),
            hint: o.imagesScanned < o.imagesTotal ? t("securityKpiImagesMissing", [ o.imagesTotal - o.imagesScanned ]) : t("securityKpiImagesAll"),
            alert: false,
            filter: null,
        },
    ];
});

// Tabs
const tab = ref(typeof route.query.tab === "string" && [ "vulns", "packages" ].includes(route.query.tab) ? route.query.tab : "overview");
const tabs = computed(() => [
    {
        value: "overview",
        label: t("securityOverview"),
    },
    {
        value: "vulns",
        label: `${t("vulnerabilities")} (${overview.value?.vulns.length ?? 0})`,
    },
    {
        value: "packages",
        label: t("sbomPackages"),
    },
]);
watch(tab, (value) => {
    router.replace({ query: { ...route.query,
        tab: value === "overview" ? undefined : value } });
});

// Overview
const top = computed(() => overview.value?.vulns.slice(0, 10) ?? []);
const imageLimit = ref(10);
const shownImages = computed(() => overview.value?.images.slice(0, imageLimit.value) ?? []);

/**
 * Open an image's findings
 * @param img Image
 */
function openImage(img: ImageEntry) {
    dialog.value = { id: img.id,
        ref: img.ref,
        endpoint: endpoint.value };
}

/**
 * Open an image's findings by its name
 * @param ref Image name
 */
function openImageByRef(ref: string) {
    const img = overview.value?.images.find(i => i.ref === ref);
    if (img) {
        openImage(img);
    }
}

/**
 * Where to read about a vulnerability without a link from Trivy
 * @param id CVE or GHSA ID
 * @returns Address
 */
function cveUrl(id: string) {
    return id.startsWith("GHSA-") ? `https://github.com/advisories/${id}` : `https://nvd.nist.gov/vuln/detail/${id}`;
}

// All vulnerabilities
const flagFilters: Flag[] = [ "kev", "likely", "running", "fixable" ];
const severities = ref(new Set<Severity>());
const flags = reactive<Record<Flag, boolean>>({
    kev: false,
    likely: false,
    running: false,
    fixable: false,
});
const search = ref("");
const sort = ref<Sort>("priority");
const limit = ref(PAGE);
const expanded = ref(new Set<string>());

const presentSeverities = computed(() => SEVERITIES.filter(s => (overview.value?.counts[s] ?? 0) > 0));

/**
 * Show or hide a severity
 * @param s Severity
 */
function toggleSeverity(s: Severity) {
    const next = new Set(severities.value);
    if (next.has(s)) {
        next.delete(s);
    } else {
        next.add(s);
    }
    severities.value = next;
}

/**
 * Open or close a row
 * @param id CVE
 */
function toggleExpanded(id: string) {
    const next = new Set(expanded.value);
    if (next.has(id)) {
        next.delete(id);
    } else {
        next.add(id);
    }
    expanded.value = next;
}

/**
 * Open the list with a filter
 * @param filter Flag and severities to show
 */
function openList(filter: ListFilter) {
    severities.value = new Set(filter.severities ?? []);
    for (const f of flagFilters) {
        flags[f] = f === filter.flag;
    }
    search.value = "";
    tab.value = "vulns";
}

const filtered = computed(() => {
    const q = search.value.trim().toLowerCase();
    const list = (overview.value?.vulns ?? []).filter((v: VulnEntry) => {
        if (severities.value.size > 0 && !severities.value.has(v.severity)) {
            return false;
        }
        if ((flags.kev && !v.kev) || (flags.running && !v.running) || (flags.fixable && !v.fixable) || (flags.likely && (v.epss ?? 0) < LIKELY_EPSS)) {
            return false;
        }
        if (q && !v.id.toLowerCase().includes(q) && !v.title.toLowerCase().includes(q) && !v.packages.some(p => p.pkg.toLowerCase().includes(q)) && !v.images.some(i => i.toLowerCase().includes(q))) {
            return false;
        }
        return true;
    });
    const by: Record<Sort, (a: VulnEntry, b: VulnEntry) => number> = {
        priority: (a, b) => b.score - a.score,
        cvss: (a, b) => b.cvss - a.cvss,
        epss: (a, b) => (b.epss ?? -1) - (a.epss ?? -1),
        images: (a, b) => b.images.length - a.images.length,
        id: (a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }),
    };
    // Ties: by priority, then ID
    return list.sort((a, b) => by[sort.value](a, b) || b.score - a.score || a.id.localeCompare(b.id));
});
const pageItems = computed(() => filtered.value.slice(0, limit.value));
watch([ severities, flags, search, sort ], () => {
    limit.value = PAGE;
}, { deep: true });

// Packages: searched on every online host
const pkgQuery = ref(typeof route.query.pkg === "string" ? route.query.pkg : "");
const pkgResults = ref<(PackageMatch & { endpoint: string })[]>([]);
const pkgMore = ref(false);
const pkgFailed = ref<string[]>([]);
const pkgSearching = ref(false);
/** Hosts whose agent is online, "" for this one */
const onlineHosts = computed(() => Object.keys(root.agentList ?? {}).filter(key => root.agentStatusList?.[key] === "online"));
const hostCount = computed(() => Math.max(1, onlineHosts.value.length));
const pkgImageCount = computed(() => new Set(pkgResults.value.flatMap(m => m.images.map(i => `${m.endpoint} ${i.id}`))).size);
let pkgTimer: ReturnType<typeof setTimeout> | undefined;
let pkgRun = 0;

/**
 * A host's name
 * @param key Endpoint
 * @returns Name
 */
function hostName(key: string) {
    return key ? root.endpointDisplayFunction(key) : t("thisHost");
}

/** Search the packages of every online host */
async function searchPackages() {
    const query = pkgQuery.value.trim();
    const run = ++pkgRun;
    if (!query) {
        pkgResults.value = [];
        pkgSearching.value = false;
        return;
    }
    pkgSearching.value = true;
    const hosts = onlineHosts.value.length > 0 ? onlineHosts.value : [ "" ];
    const ask = (host: string) => new Promise<{ ok: boolean; matches?: PackageMatch[]; more?: boolean }>((resolve) => {
        const timer = setTimeout(() => resolve({ ok: false }), 15_000);
        root.emitAgent(host, "searchPackages", query, (res: { ok: boolean; matches?: PackageMatch[]; more?: boolean }) => {
            clearTimeout(timer);
            resolve(res ?? { ok: false });
        });
    });
    const answers = await Promise.all(hosts.map(async host => ({ host,
        res: await ask(host) })));
    if (run !== pkgRun) {
        return;
    }
    pkgSearching.value = false;
    pkgResults.value = answers.flatMap(a => (a.res.matches ?? []).map(m => ({ ...m,
        endpoint: a.host })));
    pkgMore.value = answers.some(a => a.res.more);
    pkgFailed.value = answers.filter(a => !a.res.ok).map(a => hostName(a.host));
}
watch(pkgQuery, (value) => {
    clearTimeout(pkgTimer);
    pkgTimer = setTimeout(searchPackages, 300);
    router.replace({ query: { ...route.query,
        pkg: value.trim() || undefined } });
});
watch(tab, (value) => {
    if (value === "packages" && pkgQuery.value.trim() && pkgResults.value.length === 0) {
        searchPackages();
    }
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(pkgTimer));
</script>

<style scoped lang="scss">
.security-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.security-page__title {
    margin: 0;
    font-size: var(--dk-font-size-xl, 1.5rem);
}

.security-page__spacer {
    flex: 1 1 auto;
}

.security-page__feeds {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);

    &--error {
        color: var(--dk-color-status-warning);
    }
}

.security-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-6, 48px) var(--dk-space-4);
    text-align: center;
}

.security-empty__icon {
    color: var(--dk-color-text-muted);
    font-size: 2rem;
}

.security-empty__title {
    margin: 0;
    font-size: var(--dk-font-size-lg, 1.125rem);
}

.security-empty__text {
    max-width: 32rem;
    margin: 0 0 var(--dk-space-2);
    color: var(--dk-color-text-muted);
}

// Posture
.security-posture {
    display: flex;
    align-items: center;
    gap: var(--dk-space-5, 32px);
    padding: var(--dk-space-4) var(--dk-space-5, 24px);

    @media (max-width: 575.98px) {
        flex-direction: column;
        align-items: stretch;
        gap: var(--dk-space-3);
        padding: var(--dk-space-4);
    }
}

.security-score {
    position: relative;
    flex: 0 0 112px;
    width: 112px;
    height: 112px;
    align-self: center;

    --tone: var(--dk-color-text-muted);

    &--critical { --tone: var(--dk-color-status-exited); }
    &--high { --tone: #e8590c; }
    &--medium { --tone: var(--dk-color-status-warning); }
    &--low { --tone: var(--dk-color-status-active); }
}

.security-score__ring {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
}

.security-score__track,
.security-score__value {
    fill: none;
    stroke-width: 9;
}

.security-score__track {
    stroke: var(--dk-color-hover);
}

.security-score__value {
    stroke: var(--tone);
    stroke-linecap: round;
    transition: stroke-dasharray 0.4s ease;
}

.security-score__text {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
}

.security-score__number {
    color: var(--dk-color-text-strong);
    font-size: 2rem;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    line-height: 1;
}

.security-score__label {
    margin-top: 2px;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.security-posture__body {
    flex: 1 1 auto;
    min-width: 0;
}

.security-posture__headline {
    margin: 0 0 var(--dk-space-1);
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-lg, 1.125rem);
    font-weight: 600;
}

.security-posture__sub {
    margin: 0 0 var(--dk-space-3);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.security-bar {
    display: flex;
    gap: 2px;
    height: 10px;
    overflow: hidden;
    border-radius: var(--dk-radius-pill);
}

.security-bar__part {
    flex-basis: 0;
    min-width: 4px;

    &--critical { background: var(--dk-color-status-exited); }
    &--high { background: #f97316; }
    &--medium { background: var(--dk-color-warning); }
    &--low { background: color-mix(in srgb, var(--dk-color-text-muted) 55%, transparent); }
    &--unknown { background: color-mix(in srgb, var(--dk-color-text-muted) 30%, transparent); }
}

.security-legend {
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
        font-variant-numeric: tabular-nums;
    }
}

.security-legend__swatch {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 4px;
    border-radius: 2px;
}

// Key figures
.security-kpis {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--dk-space-3);
    margin: var(--dk-space-3) 0 var(--dk-space-4);

    @media (max-width: 991.98px) {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    @media (max-width: 575.98px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

.security-kpi {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    padding: var(--dk-space-3);
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-md);
    background: var(--dk-color-surface);
    color: inherit;
    text-align: left;

    &:not(:disabled):hover {
        border-color: var(--dk-color-accent);
    }

    &:disabled {
        cursor: default;
    }

    &--alert {
        border-left: 3px solid var(--dk-color-status-exited);
    }

    &--alert.security-kpi--likely,
    &--alert.security-kpi--running {
        border-left-color: #f97316;
    }
}

.security-kpi__value {
    color: var(--dk-color-text-strong);
    font-size: 1.5rem;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    line-height: 1.2;
}

.security-kpi__label {
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-sm);
    font-weight: 500;
}

.security-kpi__hint {
    overflow: hidden;
    max-width: 100%;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
}

// Overview
.security-overview {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--dk-space-4);
    align-items: start;
    margin-top: var(--dk-space-3);

    @media (max-width: 1199.98px) {
        grid-template-columns: minmax(0, 1fr);
    }
}

#security-panel-vulns {
    margin-top: var(--dk-space-3);
}

.security-top {
    margin: 0;
    padding: 0;
    list-style: none;
}

.security-top__item {
    display: flex;
    gap: var(--dk-space-3);
    padding: var(--dk-space-3) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
}

.security-top__main {
    flex: 1 1 auto;
    min-width: 0;
}

.security-top__line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-1) var(--dk-space-2);
}

.security-top__title {
    overflow: hidden;
    margin-top: 2px;
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.security-top__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--dk-space-2);
    margin-top: 2px;
    font-size: var(--dk-font-size-xs);
}

.security-pill {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    border-radius: var(--dk-radius-sm);
    background: color-mix(in srgb, var(--tone) 16%, transparent);
    color: var(--tone);
    font-variant-numeric: tabular-nums;
    font-weight: 700;

    --tone: var(--dk-color-text-muted);

    &--sm {
        width: 32px;
        height: 26px;
        font-size: var(--dk-font-size-sm);
    }

    &--critical { --tone: var(--dk-color-status-exited); }
    &--high { --tone: #e8590c; }
    &--medium { --tone: var(--dk-color-status-warning); }
    &--clean { --tone: var(--dk-color-status-active); }
}

.security-cve,
.security-cve-text {
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    font-weight: 600;
}

.security-sev {
    font-size: var(--dk-font-size-xs);
    font-variant-numeric: tabular-nums;
    font-weight: 600;

    &--critical { color: var(--dk-color-status-exited); }
    &--high { color: #e8590c; }
    &--medium { color: var(--dk-color-status-warning); }
    &--low,
    &--unknown { color: var(--dk-color-text-muted); }
}

.security-sev__cvss {
    margin-left: 0.3em;
}

.security-mono {
    font-family: var(--dk-font-mono);
}

.security-muted {
    color: var(--dk-color-text-muted);
}

.security-fix {
    color: var(--dk-color-status-active);
    font-family: var(--dk-font-mono);
}

.security-link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--dk-color-accent);
    font-size: var(--dk-font-size-sm);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
}

.security-more {
    display: block;
    width: 100%;
    padding: var(--dk-space-2);
    border: 0;
    border-top: 1px solid var(--dk-color-border);
    background: none;
    color: var(--dk-color-accent);
    font-size: var(--dk-font-size-sm);

    &:hover {
        background: var(--dk-color-hover);
    }
}

// Images to prioritize
.security-images {
    margin: 0;
    padding: 0;
    list-style: none;
}

.security-image {
    display: flex;
    align-items: center;
    gap: var(--dk-space-3);
    width: 100%;
    padding: var(--dk-space-2) var(--dk-space-4);
    border: 0;
    border-top: 1px solid var(--dk-color-border);
    background: none;
    color: inherit;
    text-align: left;

    &:hover {
        background: var(--dk-color-hover);
    }
}

.security-image__main {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.security-image__ref {
    overflow: hidden;
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.security-image__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px var(--dk-space-2);
    font-size: var(--dk-font-size-xs);
}

.security-image__kev {
    color: var(--dk-color-status-exited);
    font-weight: 600;
}

.security-image__chevron {
    color: var(--dk-color-text-muted);
    font-size: 0.75rem;
}

// All vulnerabilities
.security-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: var(--dk-space-2);
    padding-top: var(--dk-space-3);
    padding-bottom: var(--dk-space-3);
}

.security-toolbar__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2) var(--dk-space-4);
}

.security-chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-1);
}

.security-chip {
    display: inline-flex;
    align-items: center;
    padding: 2px 10px;
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-pill);
    background: transparent;
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-xs);

    &:hover {
        border-color: var(--dk-color-text-muted);
    }

    &.active {
        border-color: var(--dk-color-accent);
        background: color-mix(in srgb, var(--dk-color-accent) 15%, transparent);
        color: var(--dk-color-text-strong);
    }
}

.security-search {
    position: relative;
    flex: 0 1 320px;

    input {
        padding-left: 28px;
    }

    @media (max-width: 575.98px) {
        flex: 1 1 100%;
    }
}

.security-search__icon {
    position: absolute;
    top: 50%;
    left: 10px;
    color: var(--dk-color-text-muted);
    font-size: 0.75rem;
    transform: translateY(-50%);
}

.security-sort {
    display: flex;
    align-items: center;
    gap: var(--dk-space-2);
    margin: 0;
    font-size: var(--dk-font-size-sm);

    select {
        width: auto;
    }
}

.security-search--wide {
    flex: 0 1 420px;
}

.security-toolbar__hint {
    font-size: var(--dk-font-size-xs);
}

.security-pkgs {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--dk-font-size-sm);

    th,
    td {
        padding: var(--dk-space-2) var(--dk-space-4);
        border-top: 1px solid var(--dk-color-border);
        text-align: left;
        vertical-align: top;
    }

    thead th {
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
    }

    @media (max-width: 767.98px) {
        .security-pkgs__optional {
            display: none;
        }

        th,
        td {
            padding: var(--dk-space-2);
        }
    }
}

.security-pkgs__name {
    color: var(--dk-color-text-strong);
    word-break: break-all;
}

.security-pkgs__purl {
    display: block;
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    word-break: break-all;
}

.security-pkgs__images {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
}

.security-pkgs__host {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.security-count {
    margin: 0;
    padding: var(--dk-space-2) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.security-vulns {
    margin: 0;
    padding: 0;
    list-style: none;
}

.security-vuln {
    border-top: 1px solid var(--dk-color-border);

    &.open {
        background: color-mix(in srgb, var(--dk-color-hover) 50%, transparent);
    }
}

.security-vuln__row {
    display: grid;
    grid-template-columns: auto 11rem minmax(0, 1fr) auto 6.5rem auto;
    gap: var(--dk-space-3);
    align-items: center;
    width: 100%;
    padding: var(--dk-space-2) var(--dk-space-4);
    border: 0;
    background: none;
    color: inherit;
    text-align: left;

    &:hover {
        background: var(--dk-color-hover);
    }

    @media (max-width: 767.98px) {
        grid-template-columns: auto minmax(0, 1fr) auto;
        grid-template-areas:
            "pill id chevron"
            "pill pkg pkg"
            "pill tags tags";
        row-gap: 4px;

        .security-pill { grid-area: pill; align-self: start; }
        .security-vuln__id { grid-area: id; }
        .security-vuln__pkg { grid-area: pkg; }
        .security-vuln__tags { grid-area: tags; }
        .security-vuln__images { display: none; }
        .security-vuln__chevron { grid-area: chevron; }
    }
}

.security-vuln__id {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.security-vuln__pkg {
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: var(--dk-font-size-sm);
}

.security-vuln__title {
    overflow: hidden;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.security-vuln__images {
    font-size: var(--dk-font-size-xs);
    text-align: right;
}

.security-vuln__chevron {
    color: var(--dk-color-text-muted);
    font-size: 0.75rem;
    transition: transform 0.15s ease;

    .open & {
        transform: rotate(180deg);
    }
}

.security-vuln__details {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-3);
    padding: var(--dk-space-1) var(--dk-space-4) var(--dk-space-4) calc(var(--dk-space-4) + 32px + var(--dk-space-3));

    @media (max-width: 767.98px) {
        padding-left: var(--dk-space-4);
    }
}

.security-facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-2) var(--dk-space-5, 32px);
    margin: 0;
    font-size: var(--dk-font-size-sm);

    dt {
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 400;
    }

    dd {
        margin: 0;
        color: var(--dk-color-text-strong);
        font-variant-numeric: tabular-nums;
    }
}

.security-packages {
    width: 100%;
    max-width: 40rem;
    border-collapse: collapse;
    font-size: var(--dk-font-size-sm);

    th,
    td {
        padding: 4px var(--dk-space-3) 4px 0;
        border-bottom: 1px solid var(--dk-color-border);
        text-align: left;
        word-break: break-all;
    }

    th {
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
    }
}

.security-vuln__in {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-1) var(--dk-space-2);
    font-size: var(--dk-font-size-sm);
}

.security-image-chip {
    padding: 1px 8px;
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-surface);
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    word-break: break-all;

    &:hover {
        border-color: var(--dk-color-accent);
    }
}
</style>
