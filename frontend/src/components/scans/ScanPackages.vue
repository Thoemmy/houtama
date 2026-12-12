<template>
    <div class="scan-packages">
        <p v-if="count === 0" class="scan-empty">{{ $t("sbomNoPackages") }}</p>
        <p v-else-if="packages === null" class="scan-empty">{{ $t("loading") }}</p>
        <template v-else>
            <div class="scan-filters">
                <input v-model="search" type="search" class="form-control form-control-sm scan-search" :placeholder="$t('sbomSearchImage')" :aria-label="$t('sbomSearchImage')">
                <span class="scan-filters__meta">{{ $t("sbomPackageCount", [ filtered.length ], filtered.length) }}</span>
            </div>
            <p v-if="filtered.length === 0" class="scan-empty">{{ $t("sbomNoMatch") }}</p>
            <div v-else class="scan-table-wrap" :class="{ 'scan-table-wrap--fill': fill }">
                <table class="scan-table">
                    <thead>
                        <tr>
                            <th scope="col">{{ $t("scanPackage") }}</th>
                            <th scope="col">{{ $t("sbomVersion") }}</th>
                            <th scope="col">{{ $t("sbomType") }}</th>
                            <th scope="col">{{ $t("sbomLicenses") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="p in visible" :key="`${p.type} ${p.name} ${p.version}`" class="scan-package">
                            <td class="scan-table__mono scan-table__pkg">
                                {{ p.name }}
                                <span v-if="p.purl" class="scan-table__target">{{ p.purl }}</span>
                            </td>
                            <td class="scan-table__mono" :data-label="$t('sbomVersion')">{{ p.version || "–" }}</td>
                            <td :data-label="$t('sbomType')">{{ p.type }}</td>
                            <td class="scan-table__licenses" :data-label="$t('sbomLicenses')">{{ p.licenses || "–" }}</td>
                        </tr>
                    </tbody>
                </table>
                <button v-if="filtered.length > visible.length" type="button" class="scan-more" @click="limit += PAGE">
                    {{ $t("scanShowMore", [ filtered.length - visible.length ]) }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
/**
 * The packages of an image from its latest scan, with search; loaded when
 * shown, again when the scan changes.
 */
import { computed, getCurrentInstance, ref, watch } from "vue";
import type { ImagePackage } from "./scans";

const props = defineProps<{
    endpoint: string;
    imageId: string;
    /** Packages the scan found; 0 for scans made before packages were listed */
    count: number;
    /** Time of the scan: a new one reloads the list */
    scannedAt: string;
    fill?: boolean;
}>();

const PAGE = 200;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const packages = ref<ImagePackage[] | null>(null);
const search = ref("");
const limit = ref(PAGE);

/** Load the packages */
function load() {
    if (props.count === 0) {
        return;
    }
    root.emitAgent(props.endpoint, "imagePackages", props.imageId, (res: { ok: boolean; msg?: string; packages?: ImagePackage[] }) => {
        if (res.ok) {
            packages.value = res.packages ?? [];
        } else {
            root.toastRes(res);
        }
    });
}
watch(() => `${props.endpoint} ${props.imageId} ${props.scannedAt}`, () => {
    packages.value = null;
    load();
}, { immediate: true });

const filtered = computed(() => {
    const query = search.value.trim().toLowerCase();
    const list = packages.value ?? [];
    return query ? list.filter(p => `${p.name} ${p.version} ${p.purl} ${p.licenses} ${p.type}`.toLowerCase().includes(query)) : list;
});
const visible = computed(() => filtered.value.slice(0, limit.value));
watch(search, () => {
    limit.value = PAGE;
});
</script>

<style scoped lang="scss">
@import "./scan-table.scss";
</style>
