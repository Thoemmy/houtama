<template>
    <DkModal :model-value="modelValue" :title="$t('updateStackTitle', [ stackName ])" :ok-title="$t('update')" @update:model-value="emit('update:modelValue', $event)" @ok="emit('confirm', backup)">
        <p>{{ $t("updateStackMsg") }}</p>
        <div class="form-check">
            <input id="update-backup" v-model="backup" class="form-check-input" type="checkbox">
            <label class="form-check-label" for="update-backup">{{ $t("backupBeforeUpdate") }}</label>
        </div>
        <p class="form-text update-dialog__hint">{{ $t("backupBeforeUpdateHint", [ volumeList, total ], volumes.length) }}</p>
        <p v-if="backup && lastBackup" class="form-text mb-0">{{ $t("lastBackupWas", [ $t("timeAgo", [ ago(lastBackup) ]) ]) }}</p>
    </DkModal>
</template>

<script setup lang="ts">
/**
 * Before updating a stack that has volumes: offer to back them up first.
 * The choice is remembered for next time.
 */
import { computed, ref, watch } from "vue";
import DkModal from "../ui/DkModal.vue";
import { ago } from "../volumes/volumes";
import type { VolumeInfo } from "../volumes/volumes";
import { formatBytes } from "./stackDetails";

const STORAGE_KEY = "kontama.backupBeforeUpdate";

const props = defineProps<{
    modelValue: boolean;
    stackName: string;
    volumes: VolumeInfo[];
}>();

const emit = defineEmits<{
    (e: "update:modelValue", value: boolean): void;
    /** Update, with or without a backup first */
    (e: "confirm", backup: boolean): void;
}>();

const backup = ref(localStorage.getItem(STORAGE_KEY) !== "0");
watch(backup, value => localStorage.setItem(STORAGE_KEY, value ? "1" : "0"));

const volumeList = computed(() => props.volumes.map(volume => volume.name).join(", "));
const total = computed(() => formatBytes(props.volumes.reduce((sum, volume) => sum + Math.max(0, volume.sizeBytes), 0)));
const lastBackup = computed(() => props.volumes.map(volume => volume.lastBackup).filter((time): time is string => !!time).sort().pop() ?? "");
</script>

<style scoped lang="scss">
.update-dialog__hint {
    margin: var(--dk-space-1) 0 0 1.5em;
}
</style>
