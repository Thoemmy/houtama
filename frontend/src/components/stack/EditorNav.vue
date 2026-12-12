<template>
    <nav class="editor-nav" :class="{ 'editor-nav--chips': chips }" :aria-label="$t('stackSections')">
        <div class="editor-nav__group">
            <h3 class="editor-nav__heading">{{ $t("servicesHeading") }}</h3>
            <ul class="editor-nav__list">
                <li v-for="item in services" :key="item.name">
                    <button
                        type="button"
                        class="editor-nav__item"
                        :class="{ active: modelValue === `service:${item.name}` }"
                        :aria-current="modelValue === `service:${item.name}` ? 'true' : undefined"
                        @click="emit('update:modelValue', `service:${item.name}`)"
                    >
                        <DkStatus v-if="!ctx.isAdd" :state="item.state ?? 'created'" hide-label decorative />
                        <span class="editor-nav__name">{{ item.name }}</span>
                        <span v-if="hints?.perService.value[item.name]" class="editor-nav__hints" :title="$t('composeHintsCount', [ hints.perService.value[item.name] ], hints.perService.value[item.name])">
                            <font-awesome-icon icon="circle-info" aria-hidden="true" />
                            {{ hints.perService.value[item.name] }}
                            <span class="visually-hidden">{{ $t("composeHintsCount", [ hints.perService.value[item.name] ], hints.perService.value[item.name]) }}</span>
                        </span>
                        <span v-if="item.change" class="editor-nav__mark" :class="`editor-nav__mark--${item.change}`" :title="$t(item.change === 'new' ? 'serviceNew' : 'serviceModified')">
                            {{ item.change === "new" ? $t("new") : "M" }}
                            <span class="visually-hidden">{{ $t(item.change === "new" ? "serviceNew" : "serviceModified") }}</span>
                        </span>
                    </button>
                </li>
            </ul>

            <form v-if="adding" class="editor-nav__add" @submit.prevent="addService">
                <input
                    ref="addInput"
                    v-model="newName"
                    class="form-control form-control-sm"
                    :placeholder="$t('serviceNamePlaceholder')"
                    :aria-label="$t('serviceNamePlaceholder')"
                    @keydown.esc="cancelAdd"
                />
                <DkButton type="submit" size="sm" variant="primary" icon="plus" :aria-label="$t('addService')" :title="$t('addService')" />
            </form>
            <button v-else type="button" class="editor-nav__item editor-nav__item--add" @click="startAdd">
                <font-awesome-icon icon="plus" aria-hidden="true" />
                <span>{{ $t("addService") }}</span>
            </button>
        </div>

        <div class="editor-nav__group">
            <h3 class="editor-nav__heading">{{ $t("stack") }}</h3>
            <ul class="editor-nav__list">
                <li v-for="item in stackItems" :key="item.value">
                    <button
                        type="button"
                        class="editor-nav__item"
                        :class="{ active: modelValue === item.value }"
                        :aria-current="modelValue === item.value ? 'true' : undefined"
                        @click="emit('update:modelValue', item.value)"
                    >
                        <font-awesome-icon :icon="item.icon" class="editor-nav__icon" aria-hidden="true" />
                        <span class="editor-nav__name">{{ item.label }}</span>
                        <span v-if="item.count !== undefined" class="editor-nav__count">{{ item.count }}</span>
                    </button>
                </li>
            </ul>
        </div>
    </nav>
</template>

<script setup lang="ts">
/**
 * Left column of the stack editor: the services, with their live state and
 * whether they changed since editing started, and the stack-wide sections.
 * The selection is `service:<name>`, `general`, `networks`, `urls` or `env`.
 */
import { computed, getCurrentInstance, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import { parseDocument } from "yaml";
import DkButton from "../ui/DkButton.vue";
import DkStatus from "../ui/DkStatus.vue";
import { useHintState } from "./composeHintsState";
import { useStackContext } from "./context";
import { serviceState } from "./services";

defineProps<{
    modelValue: string;
    /** Horizontal chips (phones) instead of a column */
    chips?: boolean;
}>();

const emit = defineEmits<{
    (e: "update:modelValue", value: string): void;
}>();

const ctx = useStackContext();
const hints = useHintState();
const { t } = useI18n();
// Toasts live on the root component (main.ts)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

/** Services of the compose file as it was when editing started */
const originalServices = computed<Record<string, unknown>>(() => {
    try {
        const services = parseDocument(ctx.original.yaml).toJS()?.services;
        return services && typeof services === "object" ? services : {};
    } catch (e) {
        return {};
    }
});

const services = computed(() => Object.entries(ctx.jsonConfig.services ?? {}).map(([ name, service ]) => {
    let change: "" | "new" | "modified" = "";
    if (!ctx.isAdd || ctx.original.yaml) {
        if (!(name in originalServices.value)) {
            change = "new";
        } else if (JSON.stringify(service) !== JSON.stringify(originalServices.value[name])) {
            change = "modified";
        }
    }
    return {
        name,
        state: serviceState(ctx.serviceStatusList, name),
        change,
    };
}));

/** Variables set in .env (lines that are not blank or comments) */
const envCount = computed(() => (ctx.stack.composeENV ?? "").split("\n").filter(line => /^\s*[^#\s]/.test(line)).length);

const stackItems = computed(() => {
    const urls = ctx.jsonConfig["x-dockge"]?.urls;
    return [
        ...(ctx.isAdd ? [{
            value: "general",
            label: t("general"),
            icon: "sliders",
            count: undefined,
        }] : []),
        {
            value: "networks",
            label: t("network", 2),
            icon: "network-wired",
            count: Object.keys(ctx.jsonConfig.networks ?? {}).length,
        },
        {
            value: "urls",
            label: t("linksUrls"),
            icon: "link",
            count: Array.isArray(urls) ? urls.length : 0,
        },
        {
            value: "env",
            label: ".env",
            icon: "file-lines",
            count: envCount.value,
        },
    ];
});

// Adding a service
const adding = ref(false);
const newName = ref("");
const addInput = ref<HTMLInputElement | null>(null);

/** Show the name field */
function startAdd() {
    adding.value = true;
    nextTick(() => addInput.value?.focus());
}

/** Hide the name field */
function cancelAdd() {
    adding.value = false;
    newName.value = "";
}

/** Add a service with default settings and select it */
function addService() {
    const name = newName.value.trim();
    if (!name) {
        root.toastError(t("serviceNameEmpty"));
        return;
    }
    if (!ctx.jsonConfig.services) {
        ctx.jsonConfig.services = {};
    }
    if (ctx.jsonConfig.services[name]) {
        root.toastError(t("serviceNameExists"));
        return;
    }
    ctx.jsonConfig.services[name] = {
        restart: "unless-stopped",
    };
    cancelAdd();
    emit("update:modelValue", `service:${name}`);
}
</script>

<style scoped lang="scss">
.editor-nav {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-5);
}

.editor-nav__heading {
    margin: 0 0 var(--dk-space-2);
    padding: 0 var(--dk-space-2);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}

.editor-nav__list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.editor-nav__item {
    display: flex;
    align-items: center;
    gap: var(--dk-space-2);
    width: 100%;
    min-height: 32px;
    padding: var(--dk-space-1) var(--dk-space-2);
    border: 0;
    border-radius: var(--dk-radius-sm);
    background: transparent;
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-sm);
    text-align: left;

    &:hover {
        background-color: var(--dk-color-hover);
    }

    &.active {
        background-color: var(--dk-color-selected);
        color: var(--dk-color-text-strong);
        font-weight: 600;
    }
}

.editor-nav__item--add {
    color: var(--dk-color-accent);
}

.editor-nav__name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.editor-nav__icon {
    width: 14px;
    color: var(--dk-color-text-muted);
}

.editor-nav__count {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 400;
}

.editor-nav__hints {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--dk-color-status-warning);
    font-size: var(--dk-font-size-xs);
    font-weight: 600;

    svg {
        font-size: 0.85em;
    }
}

.editor-nav__mark {
    padding: 0 0.45em;
    border-radius: var(--dk-radius-xs);
    font-size: 10px;
    font-weight: 700;
    line-height: 1.6;
    text-transform: uppercase;
}

.editor-nav__mark--modified {
    background-color: color-mix(in srgb, var(--dk-color-status-warning) 18%, transparent);
    color: var(--dk-color-status-warning);
}

.editor-nav__mark--new {
    background-color: color-mix(in srgb, var(--dk-color-status-active) 18%, transparent);
    color: var(--dk-color-status-active);
}

.editor-nav__add {
    display: flex;
    gap: var(--dk-space-1);
    margin-top: var(--dk-space-1);
}

// Phones: one scrolling row of chips
.editor-nav--chips {
    flex-direction: row;
    gap: var(--dk-space-2);
    overflow-x: auto;
    padding-bottom: var(--dk-space-1);
    scrollbar-width: none;

    .editor-nav__heading {
        display: none;
    }

    .editor-nav__group,
    .editor-nav__list {
        display: flex;
        flex: none;
        gap: var(--dk-space-2);
    }

    .editor-nav__item {
        width: auto;
        border: 1px solid var(--dk-color-border);
        border-radius: var(--dk-radius-pill);
        padding: var(--dk-space-1) var(--dk-space-3);
        white-space: nowrap;
    }

    .editor-nav__name {
        overflow: visible;
    }

    .editor-nav__add {
        margin-top: 0;

        input {
            width: 140px;
        }
    }
}
</style>
