<template>
    <section class="logs dk-panel" :aria-label="$t('logs')">
        <header class="logs__bar">
            <h2 class="logs__title">{{ $t("logs") }}</h2>
            <div class="logs__chips" role="group" :aria-label="$t('logsService')">
                <button
                    type="button"
                    class="logs__chip"
                    :class="{ active: selected === '' }"
                    :aria-pressed="selected === ''"
                    @click="select('')"
                >
                    {{ $t("all") }}
                </button>
                <button
                    v-for="service in serviceNames"
                    :key="service"
                    type="button"
                    class="logs__chip"
                    :class="{ active: selected === service }"
                    :aria-pressed="selected === service"
                    @click="select(service)"
                >
                    <span class="logs__swatch" :class="colorClass(service)" aria-hidden="true" />
                    {{ service }}
                </button>
            </div>
            <div class="logs__tools">
                <div class="logs__search">
                    <font-awesome-icon icon="search" class="logs__search-icon" aria-hidden="true" />
                    <input v-model="filter" type="search" class="logs__filter" :placeholder="$t('filterLogs')" :aria-label="$t('filterLogs')" autocomplete="off" spellcheck="false">
                </div>
                <button type="button" class="logs__tool" :class="{ active: wrap }" :aria-pressed="wrap" :title="$t('wrapLines')" :aria-label="$t('wrapLines')" @click="wrap = !wrap">
                    <font-awesome-icon icon="arrow-turn-down" />
                </button>
                <button type="button" class="logs__tool" :title="$t('downloadLogs')" :aria-label="$t('downloadLogs')" @click="download">
                    <font-awesome-icon icon="download" />
                </button>
                <button type="button" class="logs__tool" :title="$t('clearLogs')" :aria-label="$t('clearLogs')" @click="clear">
                    <font-awesome-icon icon="eraser" />
                </button>
            </div>
        </header>

        <div ref="scroller" class="logs__body" :class="{ 'logs__body--wrap': wrap }" role="log" aria-live="off" tabindex="0" @scroll="onScroll">
            <p v-if="lines.length === 0" class="logs__empty">{{ $t("noLogsYet") }}</p>
            <p v-else-if="visible.length === 0" class="logs__empty">{{ $t("noMatchingLogs") }}</p>
            <div v-for="line in visible" :key="line.id" class="logs__line" :class="`logs__line--${line.level}`">
                <time v-if="line.time" class="logs__time" :datetime="line.time" :title="line.time">{{ shortTime(line.time, locale) }}</time>
                <span v-else class="logs__time" />
                <span v-if="line.service" class="logs__service" :class="colorClass(line.service)" :title="line.container">{{ line.service }}</span>
                <span class="logs__text" :class="{ 'logs__text--system': !line.container }"><template v-for="(part, index) in highlight(line.text)" :key="index"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
            </div>
        </div>

        <button v-if="unseen > 0" type="button" class="logs__latest" @click="scrollToEnd">
            <font-awesome-icon icon="arrow-down" aria-hidden="true" />
            {{ $t("newLogLines", [ unseen ], unseen) }}
        </button>
    </section>
</template>

<script setup lang="ts">
/**
 * The Logs tab: the stack's `docker compose logs`, one row per line with
 * its time and service, in a colour per service. Show one service or all,
 * filter by text, wrap long lines, download what is shown.
 *
 * The output comes through the same "combined terminal" as before
 * (backend: Stack.joinCombinedTerminal); this registers itself in place of
 * an xterm terminal and parses the text (logs.ts). The list follows new
 * lines while it is scrolled to the end.
 */
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { LogParser, serviceOf, shortTime } from "./logs";
import type { LogLine } from "./logs";
import { useStackContext } from "./context";

const props = defineProps<{
    /** Name of the combined terminal on the agent */
    name: string;
    endpoint: string;
}>();

interface ShownLine extends LogLine {
    service: string;
}

/** Lines kept; older ones drop off */
const MAX_LINES = 5000;
/** Lines drawn at once: the newest that match */
const MAX_SHOWN = 1500;
/** Colours for services, by position in the compose file */
const COLORS = 8;

const ctx = useStackContext();
const { locale } = useI18n();
const route = useRoute();
const router = useRouter();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const parser = new LogParser();
const lines = shallowRef<ShownLine[]>([]);
const filter = ref("");
const wrap = ref(true);
const scroller = ref<HTMLElement | null>(null);
const atEnd = ref(true);
const unseen = ref(0);

/** Services of the stack, with their container_name */
const services = computed(() => Object.entries(ctx.jsonConfig?.services ?? {}).map(([ name, config ]) => ({
    name,
    containerName: (config as { container_name?: string } | null)?.container_name,
})));

/** Services for the chips: those in the file, then any others that logged */
const serviceNames = computed(() => {
    const names = services.value.map(service => service.name);
    for (const line of lines.value) {
        if (line.service && !names.includes(line.service)) {
            names.push(line.service);
        }
    }
    return names;
});

// The service picked comes from the address (?service=), so the Logs buttons of the service rows can link here
const selected = computed(() => {
    const service = route.query.tab === "logs" ? route.query.service : undefined;
    return typeof service === "string" ? service : "";
});

/**
 * Show one service, or all
 * @param service Service, "" for all
 */
function select(service: string) {
    const query = { ...route.query };
    if (service) {
        query.service = service;
    } else {
        delete query.service;
    }
    router.replace({
        path: route.path,
        query,
    });
}

/**
 * The colour class of a service
 * @param service Service
 * @returns Class
 */
function colorClass(service: string): string {
    let index = serviceNames.value.indexOf(service);
    if (index < 0) {
        index = 0;
    }
    return `logs__color-${index % COLORS}`;
}

const visible = computed(() => {
    const query = filter.value.trim().toLowerCase();
    const matching = lines.value.filter(line => (selected.value === "" || line.service === selected.value)
        && (query === "" || line.text.toLowerCase().includes(query) || line.service.toLowerCase().includes(query)));
    return matching.slice(-MAX_SHOWN);
});

/**
 * A message cut into pieces that match the filter and pieces that don't
 * @param text Message
 * @returns Pieces
 */
function highlight(text: string): { text: string; match: boolean }[] {
    const query = filter.value.trim();
    if (query === "") {
        return [{
            text,
            match: false,
        }];
    }
    const parts: { text: string; match: boolean }[] = [];
    const lower = text.toLowerCase();
    const needle = query.toLowerCase();
    let from = 0;
    for (let index = lower.indexOf(needle); index !== -1; index = lower.indexOf(needle, from)) {
        if (index > from) {
            parts.push({
                text: text.slice(from, index),
                match: false,
            });
        }
        parts.push({
            text: text.slice(index, index + needle.length),
            match: true,
        });
        from = index + needle.length;
    }
    if (from < text.length) {
        parts.push({
            text: text.slice(from),
            match: false,
        });
    }
    return parts;
}

// Output from the agent
const sink = {
    write(data: string) {
        const added = parser.feed(data).map(line => ({
            ...line,
            service: serviceOf(line.container, services.value),
        }));
        if (added.length === 0) {
            return;
        }
        const next = lines.value.concat(added);
        lines.value = next.length > MAX_LINES ? next.slice(-MAX_LINES) : next;
        triggerRef(lines);
        if (atEnd.value) {
            nextTick(scrollToEnd);
        } else {
            unseen.value += added.length;
        }
    },
};

/** Whether the list is scrolled to (nearly) the end */
function onScroll() {
    const el = scroller.value;
    if (!el) {
        return;
    }
    atEnd.value = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
    if (atEnd.value) {
        unseen.value = 0;
    }
}

/** Scroll to the newest line and follow from there */
function scrollToEnd() {
    const el = scroller.value;
    if (el) {
        el.scrollTop = el.scrollHeight;
    }
    atEnd.value = true;
    unseen.value = 0;
}

/** Empty the list (the containers' logs stay as they are) */
function clear() {
    lines.value = [];
    unseen.value = 0;
}

/** Save the lines shown as a text file */
function download() {
    const text = visible.value.map(line => [ line.time, line.container ? `${line.container} |` : "", line.text ].filter(Boolean).join(" ")).join("\n");
    const url = URL.createObjectURL(new Blob([ text + "\n" ], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${ctx.stack.name || "stack"}${selected.value ? "-" + selected.value : ""}-logs.txt`;
    link.click();
    URL.revokeObjectURL(url);
}

// Switching service or filter: start at the newest line
watch([ selected, filter ], () => nextTick(scrollToEnd));
// Opening the tab: the list had no size while hidden
watch(() => ctx.currentTab, (tab) => {
    if (tab === "logs") {
        nextTick(scrollToEnd);
    }
});

onMounted(() => {
    root.bindTerminal(props.endpoint, props.name, sink);
});

onBeforeUnmount(() => {
    root.unbindTerminal(props.name);
});

defineExpose({
    scrollToEnd,
});
</script>

<style scoped lang="scss">
.logs {
    position: relative;
    margin-bottom: var(--dk-space-4);
}

.logs__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-2) var(--dk-space-3);
    border-bottom: 1px solid var(--dk-color-border);
}

.logs__title {
    margin: 0 var(--dk-space-2) 0 0;
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-md);
    font-weight: 600;
}

.logs__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-1);
    min-width: 0;
}

.logs__chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--dk-color-border-strong);
    border-radius: var(--dk-radius-xs);
    background: transparent;
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-xs);
    white-space: nowrap;

    &:hover {
        background-color: var(--dk-color-hover);
    }

    &.active {
        border-color: var(--dk-color-accent);
        background-color: color-mix(in srgb, var(--dk-color-accent) 14%, transparent);
        color: var(--dk-color-text-strong);
    }
}

.logs__swatch {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background-color: currentColor;
}

.logs__tools {
    display: flex;
    align-items: center;
    gap: var(--dk-space-1);
    margin-left: auto;
}

.logs__search {
    position: relative;
}

.logs__search-icon {
    position: absolute;
    top: 50%;
    left: 8px;
    color: var(--dk-color-placeholder);
    font-size: 11px;
    transform: translateY(-50%);
    pointer-events: none;
}

.logs__filter {
    width: 180px;
    height: 28px;
    padding: 0 8px 0 26px;
    border: 1px solid var(--dk-color-input-border);
    border-radius: var(--dk-radius-xs);
    background-color: var(--dk-color-surface-sunken);
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-xs);

    &:focus {
        border-color: var(--dk-color-accent);
        outline: none;
    }
}

.logs__tool {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--dk-radius-xs);
    background: transparent;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);

    &:hover {
        background-color: var(--dk-color-hover);
        color: var(--dk-color-text-strong);
    }

    &.active {
        border-color: var(--dk-color-border-strong);
        color: var(--dk-color-text-strong);
    }
}

.logs__body {
    // Fills the window below the header, less the deploy output drawer when it shows (Compose.vue)
    height: max(240px, calc(100vh - 360px - var(--output-space, 0px)));
    padding: var(--dk-space-2) var(--dk-space-3);
    overflow: auto;
    background-color: var(--dk-term-bg);
    color: var(--dk-term-fg);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
    line-height: 1.7;

    &:focus-visible {
        outline: 2px solid var(--dk-color-accent);
        outline-offset: -2px;
    }

    @media (max-width: 767.98px) {
        height: max(200px, calc(100dvh - 330px - 70px - var(--output-space, 0px)));
    }
}

.logs__line {
    display: flex;
    gap: 10px;
    white-space: pre;

    .logs__body--wrap & {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
    }

    &:hover {
        background-color: color-mix(in srgb, var(--dk-term-fg) 6%, transparent);
    }
}

.logs__time {
    flex: 0 0 auto;
    min-width: 8ch;
    color: var(--dk-term-white);
    user-select: none;
}

.logs__service {
    flex: 0 0 auto;
    width: 14ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.logs__text {
    flex: 1;
    min-width: 0;

    &--system {
        color: var(--dk-term-white);
        font-style: italic;
    }

    mark {
        padding: 0;
        border-radius: 2px;
        background-color: color-mix(in srgb, var(--dk-term-yellow) 45%, transparent);
        color: inherit;
    }
}

.logs__line--error .logs__text {
    color: var(--dk-term-red);
}

.logs__line--warn .logs__text {
    color: var(--dk-term-yellow);
}

.logs__empty {
    margin: var(--dk-space-4) 0;
    color: var(--dk-term-white);
    font-family: var(--dk-font-sans, inherit);
}

.logs__latest {
    position: absolute;
    right: var(--dk-space-5);
    bottom: var(--dk-space-4);
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
    padding: 6px 12px;
    border: 0;
    border-radius: var(--dk-radius-xs);
    background-color: var(--dk-color-accent);
    color: var(--dk-color-text-on-accent);
    font-size: var(--dk-font-size-xs);
    font-weight: 600;
    box-shadow: 0 4px 14px rgb(0 0 0 / 30%);
}

// Service colours: the terminal palette, readable in both themes
$colors: blue, magenta, green, cyan, yellow, bright-blue, bright-magenta, bright-green;
@each $color in $colors {
    $i: index($colors, $color) - 1;
    .logs__color-#{$i} {
        color: var(--dk-term-#{$color});
    }
}

// Phones: chips scroll sideways, the filter takes the width
@media (max-width: 767.98px) {
    .logs__chips {
        flex-wrap: nowrap;
        order: 3;
        width: 100%;
        overflow-x: auto;
    }

    .logs__tools {
        flex: 1;
    }

    .logs__search {
        flex: 1;
    }

    .logs__filter {
        width: 100%;
    }
}
</style>
