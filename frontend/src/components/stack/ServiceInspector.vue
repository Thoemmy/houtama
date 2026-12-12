<template>
    <div class="inspector">
        <div class="inspector__head">
            <div class="inspector__heading">
                <span class="inspector__eyebrow">{{ $t("service") }}</span>
                <h3 class="inspector__title">{{ name }}</h3>
            </div>
            <DkButton size="sm" variant="outline-neutral" icon="trash" class="inspector__delete" :aria-label="$t('deleteServiceName', [ name ])" :title="$t('deleteServiceName', [ name ])" @click="emit('delete', name)" />
        </div>

        <div class="inspector__field">
            <label class="form-label" :for="`image-${name}`">{{ $t("dockerImage") }}</label>
            <input :id="`image-${name}`" v-model="image" class="form-control inspector__mono" placeholder="nginx:latest" />
        </div>

        <div class="inspector__field">
            <span class="form-label">{{ $t("port", 2) }}</span>
            <ArrayInput name="ports" :display-name="$t('port')" placeholder="HOST:CONTAINER" />
        </div>

        <div class="inspector__field">
            <span class="form-label">{{ $t("storage") }}</span>
            <VolumePicker :service="service" />
        </div>

        <div class="inspector__field">
            <span :id="`restart-${name}`" class="form-label">{{ $t("restartPolicy") }}</span>
            <div class="segmented" role="radiogroup" :aria-labelledby="`restart-${name}`">
                <button
                    v-for="option in restartOptions"
                    :key="option.value"
                    type="button"
                    role="radio"
                    class="segmented__item"
                    :class="{ active: restart === option.value }"
                    :aria-checked="restart === option.value"
                    @click="restart = option.value"
                >
                    {{ option.label }}
                </button>
            </div>
        </div>

        <div class="inspector__field">
            <span class="form-label">{{ $t("environmentVariable", 2) }}</span>
            <ArrayInput name="environment" :display-name="$t('environmentVariable')" placeholder="KEY=VALUE" />
        </div>

        <div class="inspector__field">
            <span class="form-label">{{ $t("network", 2) }}</span>
            <div v-if="networkList.length === 0 && Array.isArray(service.networks) && service.networks.length > 0" class="text-warning mb-2">
                {{ $t("NoNetworksAvailable") }}
            </div>
            <ArraySelect name="networks" :display-name="$t('network')" placeholder="Network Name" :options="networkList" />
        </div>

        <div class="inspector__field">
            <span class="form-label">{{ $t("dependsOn") }}</span>
            <ArrayInput name="depends_on" :display-name="$t('dependsOn')" :placeholder="$t('containerName')" />
        </div>
    </div>
</template>

<script setup lang="ts">
/**
 * Form for one service of the stack being edited. Edits go straight into
 * the parsed compose file (ctx.jsonConfig), which the page writes back to
 * the YAML. Provides the service to ArrayInput and ArraySelect.
 */
import { computed, provide, reactive } from "vue";
import { useI18n } from "vue-i18n";
import ArrayInput from "../ArrayInput.vue";
import ArraySelect from "../ArraySelect.vue";
import DkButton from "../ui/DkButton.vue";
import VolumePicker from "./VolumePicker.vue";
import { SERVICE_CONTEXT, useStackContext } from "./context";
import type { ServiceConfig } from "./context";

const props = defineProps<{
    name: string;
}>();

const emit = defineEmits<{
    (e: "delete", name: string): void;
}>();

const ctx = useStackContext();
const { t } = useI18n();

const service = computed<ServiceConfig>(() => ctx.jsonConfig.services?.[props.name] ?? {});

provide(SERVICE_CONTEXT, reactive({
    service,
}));

const image = computed({
    get: () => service.value.image ?? "",
    set: (value: string) => {
        service.value.image = value;
    },
});

const restartOptions = computed(() => [
    {
        value: "no",
        label: t("restartPolicyNo"),
    },
    {
        value: "always",
        label: t("restartPolicyAlways"),
    },
    {
        value: "unless-stopped",
        label: t("restartPolicyUnlessStopped"),
    },
    {
        value: "on-failure",
        label: t("restartPolicyOnFailure"),
    },
]);

const restart = computed({
    get: () => service.value.restart ?? "no",
    set: (value: string) => {
        service.value.restart = value;
    },
});

const networkList = computed(() => Object.keys(ctx.jsonConfig.networks ?? {}));
</script>

<style scoped lang="scss">
.inspector__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3);
    margin-bottom: var(--dk-space-4);
}

.inspector__heading {
    min-width: 0;
}

.inspector__eyebrow {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.inspector__title {
    margin: 0;
    overflow-wrap: anywhere;
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-lg);
    font-weight: 600;
}

.inspector__delete:hover {
    color: var(--dk-color-danger);
}

.inspector__field {
    margin-bottom: var(--dk-space-5);

    .form-label {
        display: block;
        margin-bottom: var(--dk-space-2);
        color: var(--dk-color-text-strong);
        font-size: var(--dk-font-size-sm);
        font-weight: 500;
    }
}

.inspector__mono {
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
}
</style>
