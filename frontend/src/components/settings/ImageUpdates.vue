<template>
    <div>
        <SettingsCard :title="$t('imageUpdateSchedule')" :description="$t('imageUpdateScheduleDesc')">
            <SettingsRow v-slot="{ labelId, hintId }" :label="$t('imageUpdateAuto')" :hint="$t('imageUpdateAutoHint')">
                <DkSwitch id="image-update-check" :model-value="settings.imageUpdateCheck !== false" :labelledby="labelId" :describedby="hintId" :disabled="!settingsLoaded" @update:model-value="saveSetting('imageUpdateCheck', $event)" />
            </SettingsRow>
            <SettingsRow v-slot="{ labelId }" :label="$t('imageUpdateInterval')">
                <div class="segmented" role="radiogroup" :aria-labelledby="labelId">
                    <button
                        v-for="hours in HOURS"
                        :key="hours"
                        type="button"
                        role="radio"
                        class="segmented__item"
                        :class="{ active: interval === hours }"
                        :aria-checked="interval === hours"
                        :disabled="!settingsLoaded || settings.imageUpdateCheck === false"
                        @click="interval !== hours && saveSetting('imageUpdateHours', hours)"
                    >
                        {{ $t("everyHours", [ hours ], hours) }}
                    </button>
                </div>
            </SettingsRow>
        </SettingsCard>

        <SettingsCard :title="$t('imageUpdateStatus')">
            <template #actions>
                <DkButton id="image-update-now" size="sm" variant="outline-neutral" icon="rotate" :loading="checking" @click="checkNow">{{ $t("checkNow") }}</DkButton>
            </template>
            <SettingsRow :label="$t('imageUpdateLastCheck')">
                <span class="image-updates__value">{{ checkedText }}</span>
            </SettingsRow>
            <SettingsRow :label="$t('imageUpdateResult')">
                <span class="image-updates__value">{{ report?.checkedAt ? $t("imageUpdateCounts", [ imageCount, updateCount ]) : "–" }}</span>
            </SettingsRow>
        </SettingsCard>
    </div>
</template>

<script setup lang="ts">
/**
 * Settings → Image update checks: whether this host asks the registries for
 * newer images on its own and how often; when it last did, and check now.
 */
import { computed, getCurrentInstance, inject, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { SETTINGS_CONTEXT } from "./context";
import SettingsCard from "./SettingsCard.vue";
import SettingsRow from "./SettingsRow.vue";
import DkButton from "../ui/DkButton.vue";
import DkSwitch from "../ui/DkSwitch.vue";
import { ago } from "../volumes/volumes";

interface Report {
    checkedAt: string | null;
    checking: boolean;
    stacks: Record<string, { image: string; status: string }[]>;
}

const HOURS = [ 1, 6, 12, 24 ];

const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;
const ctx = inject(SETTINGS_CONTEXT)!;
const settings = computed(() => ctx.settings);
const settingsLoaded = computed(() => ctx.settingsLoaded);
const saveSetting = (key: string, value: boolean | number | string) => ctx.saveSetting(key, value);

const interval = computed(() => HOURS.includes(Number(settings.value.imageUpdateHours)) ? Number(settings.value.imageUpdateHours) : 6);

const report = ref<Report | null>(null);
const checking = ref(false);

const images = computed(() => {
    const byImage = new Map<string, string>();
    for (const list of Object.values(report.value?.stacks ?? {})) {
        for (const item of list) {
            byImage.set(item.image, item.status);
        }
    }
    return byImage;
});
const imageCount = computed(() => images.value.size);
const updateCount = computed(() => [ ...images.value.values() ].filter(status => status === "update").length);

const checkedText = computed(() => {
    if (checking.value || report.value?.checking) {
        return t("checkingImages");
    }
    if (!report.value?.checkedAt) {
        return t("imageUpdateNever");
    }
    return t("timeAgo", [ ago(report.value.checkedAt) ]);
});

onMounted(() => {
    root.emitAgent("", "imageUpdates", (res: { ok: boolean; report?: Report }) => {
        if (res.ok && res.report) {
            report.value = res.report;
        }
    });
});

/** Ask the registries now */
function checkNow() {
    checking.value = true;
    root.emitAgent("", "checkImageUpdates", (res: { ok: boolean; msg?: string; report?: Report }) => {
        checking.value = false;
        if (res.ok && res.report) {
            report.value = res.report;
        } else {
            root.toastRes(res);
        }
    });
}
</script>

<style scoped lang="scss">
.image-updates__value {
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-sm);
}
</style>
