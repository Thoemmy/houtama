<template>
    <DkModal :model-value="modelValue" :title="$t('imageUpdates')" size="lg" @update:model-value="emit('update:modelValue', $event)">
        <p class="images__checked">
            <template v-if="checking">{{ $t("checkingImages") }}</template>
            <template v-else-if="checkedAt">{{ $t("imagesCheckedAt", [ checkedAt ]) }}</template>
            <template v-else>{{ $t("imagesNotChecked") }}</template>
        </p>

        <ul v-if="withUpdates.length > 0" class="images">
            <li v-for="item in withUpdates" :key="item.endpoint + '/' + item.stack" class="images__stack">
                <div class="images__head">
                    <router-link :to="stackUrl(item)" class="images__name" @click="emit('update:modelValue', false)">{{ item.stack }}</router-link>
                    <span v-if="item.endpoint" class="images__host">{{ hostName(item.endpoint) }}</span>
                </div>
                <ul class="images__list">
                    <li v-for="image in item.images.filter(i => i.status === 'update')" :key="image.service">
                        <span class="images__service">{{ image.service }}</span>
                        <code>{{ image.image }}</code>
                    </li>
                </ul>
            </li>
        </ul>
        <p v-else-if="checkedAt" class="images__none">
            <font-awesome-icon icon="check-circle" aria-hidden="true" /> {{ $t("allImagesCurrent") }}
        </p>

        <details v-if="notChecked.length > 0" class="images__unknown">
            <summary>{{ $t("imagesNotCheckable", [ notChecked.length ], notChecked.length) }}</summary>
            <ul>
                <li v-for="item in notChecked" :key="item.key">
                    <code>{{ item.image }}</code> — {{ item.reason }}
                </li>
            </ul>
        </details>

        <p class="images__hint">{{ $t("imageUpdatesHint") }}</p>

        <template #footer>
            <DkButton v-if="$root.can('editor')" icon="arrows-rotate" :loading="checking" @click="emit('check')">{{ $t("checkNow") }}</DkButton>
            <DkButton variant="primary" @click="emit('update:modelValue', false)">{{ $t("Close") }}</DkButton>
        </template>
    </DkModal>
</template>

<script setup lang="ts">
/**
 * Image updates of all hosts: the stacks with a newer image in the registry,
 * images that can't be checked and why, and "Check now". Hosts check by
 * themselves every 6 hours.
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import DkModal from "../ui/DkModal.vue";
import DkButton from "../ui/DkButton.vue";
import type { StackImages } from "./images";

const props = defineProps<{
    modelValue: boolean;
    stacks: StackImages[];
    checking: boolean;
    /** ISO time of the oldest last check among the hosts */
    lastChecked: string | null;
    hostName: (endpoint: string) => string;
}>();

const emit = defineEmits<{
    (e: "update:modelValue", value: boolean): void;
    (e: "check"): void;
}>();

const { locale } = useI18n();

const withUpdates = computed(() => props.stacks.filter(item => item.images.some(image => image.status === "update")));

/** Images that can't be checked or failed, one line per image */
const notChecked = computed(() => {
    const seen = new Map<string, { key: string; image: string; reason: string }>();
    for (const item of props.stacks) {
        for (const image of item.images) {
            if ((image.status === "unknown" || image.status === "error") && !seen.has(item.endpoint + image.image)) {
                seen.set(item.endpoint + image.image, {
                    key: item.endpoint + image.image,
                    image: image.image,
                    reason: image.reason ?? "",
                });
            }
        }
    }
    return [ ...seen.values() ];
});

const checkedAt = computed(() => props.lastChecked ? new Date(props.lastChecked).toLocaleString(locale.value) : null);

/**
 * Link to a stack
 * @param item Stack
 * @returns Path
 */
function stackUrl(item: StackImages): string {
    return `/compose/${item.stack}` + (item.endpoint ? `/${item.endpoint}` : "");
}
</script>

<style scoped lang="scss">
.images__checked,
.images__hint {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.images__hint {
    margin: var(--dk-space-4) 0 0;
    font-size: var(--dk-font-size-xs);
}

.images {
    margin: 0;
    padding: 0;
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-sm);
    list-style: none;
}

.images__stack {
    padding: var(--dk-space-3) var(--dk-space-4);

    & + & {
        border-top: 1px solid var(--dk-color-border);
    }
}

.images__head {
    display: flex;
    align-items: baseline;
    gap: var(--dk-space-2);
}

.images__name {
    color: var(--dk-color-text-strong);
    font-weight: 600;
}

.images__host {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.images__list {
    margin: var(--dk-space-1) 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--dk-font-size-sm);

    li {
        display: flex;
        flex-wrap: wrap;
        gap: var(--dk-space-2);
    }
}

.images__service {
    color: var(--dk-color-text-muted);
}

.images__none {
    display: flex;
    align-items: center;
    gap: var(--dk-space-2);

    svg {
        color: var(--dk-color-status-active);
    }
}

.images__unknown {
    margin-top: var(--dk-space-3);
    font-size: var(--dk-font-size-sm);

    summary {
        color: var(--dk-color-text-muted);
        cursor: pointer;
    }

    ul {
        margin: var(--dk-space-2) 0 0;
        padding-left: var(--dk-space-5);
    }
}
</style>
