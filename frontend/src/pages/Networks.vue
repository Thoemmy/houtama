<template>
    <div class="networks-page">
        <header class="networks-page__head">
            <h1 class="dk-page-title networks-page__title">{{ $t("networks") }}</h1>
            <HostPicker />
            <StorageSwitch v-if="$root?.isMobile" />
        </header>

        <FilterTiles v-model="filter" :tiles="tiles" :ariaLabel="$t('filterNetworks')" />

        <section class="dk-panel" aria-labelledby="networks-title">
            <header class="dk-panel__head networks-toolbar">
                <h2 id="networks-title" class="visually-hidden">{{ $t("networks") }}</h2>
                <div class="networks-toolbar__search">
                    <font-awesome-icon icon="search" class="networks-toolbar__search-icon" aria-hidden="true" />
                    <input v-model="search" type="search" class="form-control form-control-sm" :placeholder="$t('searchNetworks')" :aria-label="$t('searchNetworks')">
                </div>
                <span class="networks-toolbar__spacer" />
                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="broom" :disabled="removable.length === 0 || !!working" @click="showPrune = true">{{ $t("removeUnusedNetworks") }}</DkButton>
                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="plus" @click="openCreate">{{ $t("createNetwork") }}</DkButton>
            </header>

            <p v-if="loading && networks.length === 0" class="dk-panel__empty">{{ $t("loading") }}</p>
            <p v-else-if="error" class="dk-panel__empty">{{ error }}</p>
            <p v-else-if="shown.length === 0" class="dk-panel__empty">{{ $t("noMatchingNetworks") }}</p>

            <table v-else-if="!$root?.isMobile" class="networks-table">
                <thead>
                    <tr>
                        <th scope="col">{{ $t("network", 1) }}</th>
                        <th scope="col">{{ $t("networkDriver") }}</th>
                        <th scope="col">{{ $t("networkSubnet") }}</th>
                        <th scope="col">{{ $t("Status") }}</th>
                        <th scope="col">{{ $t("attachedContainers") }}</th>
                        <th scope="col"><span class="visually-hidden">{{ $t("actions") }}</span></th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="net in shown" :key="net.id" :data-network="net.name">
                        <th scope="row" class="networks-table__name">
                            <NetworkName :network="net" :endpoint="endpoint" />
                        </th>
                        <td class="networks-mono">{{ net.driver }}</td>
                        <td class="networks-mono networks-table__subnet">
                            <template v-if="net.subnets.length > 0">
                                <div v-for="sub in net.subnets" :key="sub.subnet">
                                    {{ sub.subnet }}<span v-if="sub.gateway" class="networks-muted"> · {{ sub.gateway }}</span>
                                </div>
                            </template>
                            <span v-else class="networks-muted">—</span>
                        </td>
                        <td><span class="net-status" :class="`net-status--${net.status}`"><span class="net-status__dot" aria-hidden="true" />{{ $t(`networkStatus_${net.status}`) }}</span></td>
                        <td><NetworkUsers :network="net" :endpoint="endpoint" /></td>
                        <td class="networks-table__actions">
                            <DkButton v-if="canRemove(net) && $root.can('editor')" size="sm" variant="outline-neutral" icon="trash" :disabled="!!working" :title="$t('removeNetwork')" :aria-label="`${$t('removeNetwork')}: ${net.name}`" @click="removeTarget = net" />
                        </td>
                    </tr>
                </tbody>
            </table>

            <ul v-else class="network-cards">
                <li v-for="net in shown" :key="net.id" class="network-card" :data-network="net.name">
                    <div class="network-card__top">
                        <NetworkName :network="net" :endpoint="endpoint" />
                        <DkButton v-if="canRemove(net) && $root.can('editor')" size="sm" variant="outline-neutral" icon="trash" :disabled="!!working" :aria-label="`${$t('removeNetwork')}: ${net.name}`" @click="removeTarget = net" />
                    </div>
                    <div class="network-card__meta">
                        <span class="net-status" :class="`net-status--${net.status}`"><span class="net-status__dot" aria-hidden="true" />{{ $t(`networkStatus_${net.status}`) }}</span>
                        <span class="networks-mono">{{ net.driver }}</span>
                        <span v-for="sub in net.subnets" :key="sub.subnet" class="networks-mono">{{ sub.subnet }}</span>
                    </div>
                    <NetworkUsers :network="net" :endpoint="endpoint" />
                </li>
            </ul>
        </section>

        <!-- Create -->
        <DkModal v-model="showCreate" :title="$t('createNetwork')" :ok-title="$t('create')" keep-open-on-ok :busy="working === 'create'" @ok="createNetwork">
            <form class="networks-form" @submit.prevent="createNetwork">
                <div>
                    <label for="network-name" class="form-label">{{ $t("networkName") }}</label>
                    <input id="network-name" v-model="form.name" class="form-control networks-mono" required autocomplete="off">
                </div>
                <div class="networks-form__row">
                    <div>
                        <label for="network-subnet" class="form-label">{{ $t("networkSubnet") }} <span class="networks-muted">{{ $t("optional") }}</span></label>
                        <input id="network-subnet" v-model="form.subnet" class="form-control networks-mono" placeholder="172.30.0.0/16" autocomplete="off">
                    </div>
                    <div>
                        <label for="network-gateway" class="form-label">{{ $t("networkGateway") }} <span class="networks-muted">{{ $t("optional") }}</span></label>
                        <input id="network-gateway" v-model="form.gateway" class="form-control networks-mono" placeholder="172.30.0.1" autocomplete="off" :disabled="!form.subnet">
                    </div>
                </div>
                <div class="form-check">
                    <input id="network-internal" v-model="form.internal" class="form-check-input" type="checkbox">
                    <label for="network-internal" class="form-check-label">{{ $t("networkInternal") }}</label>
                    <p class="form-text mb-0">{{ $t("networkInternalHint") }}</p>
                </div>
                <p class="form-text mb-0">{{ $t("createNetworkHint") }}</p>
            </form>
        </DkModal>

        <!-- Remove one -->
        <DkModal
            :model-value="!!removeTarget"
            :title="$t('removeNetwork')"
            :ok-title="$t('removeNetwork')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="working === 'remove'"
            @update:model-value="removeTarget = $event ? removeTarget : null"
            @ok="removeNetwork"
        >
            <i18n-t keypath="removeNetworkMsg" tag="p" class="mb-0">
                <template #name><code class="networks-code">{{ removeTarget?.name }}</code></template>
            </i18n-t>
        </DkModal>

        <!-- Remove unused -->
        <DkModal v-model="showPrune" :title="$t('removeUnusedNetworks')" :ok-title="$t('removeUnusedNetworks')" ok-variant="danger" keep-open-on-ok :busy="working === 'prune'" @ok="prune">
            <p>{{ $t("pruneNetworksMsg", [ removable.length ], removable.length) }}</p>
            <ul class="networks-prune-list">
                <li v-for="net in removable" :key="net.id"><code class="networks-code">{{ net.name }}</code></li>
            </ul>
            <p class="form-text mb-0">{{ $t("pruneNetworksHint") }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * The networks of a host: driver, subnet, whether running containers use
 * them and which; creating, removing and pruning networks.
 */
import { computed, getCurrentInstance, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import DkModal from "../components/ui/DkModal.vue";
import HostPicker, { hostFromRoute } from "../components/HostPicker.vue";
import FilterTiles from "../components/FilterTiles.vue";
import StorageSwitch from "../components/volumes/StorageSwitch.vue";
import NetworkName from "../components/networks/NetworkName.vue";
import NetworkUsers from "../components/networks/NetworkUsers.vue";
import type { NetworkInfo } from "../components/networks/networks";

type Filter = "all" | "inUse" | "idle" | "unused" | "builtin";

const { t } = useI18n();
const route = useRoute();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const endpoint = computed(() => hostFromRoute(route.query.host));

const networks = ref<NetworkInfo[]>([]);
const loading = ref(false);
const error = ref("");
/** What runs now: create, remove or prune */
const working = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;

/** Load the list, and again every minute */
function load() {
    clearTimeout(timer);
    loading.value = true;
    const key = endpoint.value;
    root.emitAgent(key, "networkList", (res: { ok: boolean; msg?: string; networks?: NetworkInfo[] }) => {
        if (key !== endpoint.value) {
            return;
        }
        loading.value = false;
        if (res.ok) {
            networks.value = res.networks ?? [];
            error.value = "";
        } else {
            error.value = res.msg ?? t("loadFailed");
        }
        timer = setTimeout(load, 60 * 1000);
    });
}

watch(endpoint, () => {
    networks.value = [];
    load();
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));

// Filters
const filter = ref<Filter>("all");
const search = ref("");
const own = computed(() => networks.value.filter(net => !net.builtin));
const byStatus = (status: string) => own.value.filter(net => net.status === status);

/**
 * Whether a network can be removed from here
 * @param net Network
 * @returns Removable
 */
function canRemove(net: NetworkInfo) {
    return net.status === "unused" && !net.builtin;
}

const removable = computed(() => networks.value.filter(canRemove));

const tiles = computed(() => [
    {
        key: "all",
        label: t("allNetworks"),
        count: own.value.length,
        sub: "",
    },
    {
        key: "inUse",
        label: t("networkStatus_inUse"),
        count: byStatus("inUse").length,
        sub: "",
    },
    {
        key: "idle",
        label: t("networkStatus_idle"),
        count: byStatus("idle").length,
        sub: "",
    },
    {
        key: "unused",
        label: t("networkStatus_unused"),
        count: removable.value.length,
        sub: "",
        tone: removable.value.length > 0 ? "warning" as const : "" as const,
    },
    {
        key: "builtin",
        label: t("networkBuiltinTile"),
        count: networks.value.length - own.value.length,
        sub: "",
    },
]);

const shown = computed(() => {
    const query = search.value.trim().toLowerCase();
    return networks.value.filter((net) => {
        if (filter.value === "builtin") {
            if (!net.builtin) {
                return false;
            }
        } else if (net.builtin || (filter.value !== "all" && net.status !== filter.value)) {
            return false;
        }
        if (query) {
            const text = [ net.name, net.project, net.driver, ...net.subnets.map(sub => sub.subnet),
                ...net.users.map(user => `${user.project} ${user.service} ${user.container} ${user.ip}`) ].join(" ").toLowerCase();
            return text.includes(query);
        }
        return true;
    });
});

// Create
const showCreate = ref(false);
const form = reactive({ name: "",
    subnet: "",
    gateway: "",
    internal: false });

/** Open the create dialog */
function openCreate() {
    Object.assign(form, { name: "",
        subnet: "",
        gateway: "",
        internal: false });
    showCreate.value = true;
}

/** Create the network in the dialog */
function createNetwork() {
    const name = form.name.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) {
        root.toastError(t("invalidNetworkName"));
        return;
    }
    working.value = "create";
    const subnet = form.subnet.trim();
    root.emitAgent(endpoint.value, "createNetwork", {
        name,
        subnet,
        gateway: subnet ? form.gateway.trim() : "",
        internal: form.internal,
    }, (res: { ok: boolean; msg?: string }) => {
        working.value = "";
        root.toastRes(res);
        if (res.ok) {
            showCreate.value = false;
            load();
        }
    });
}

// Remove
const removeTarget = ref<NetworkInfo | null>(null);

/** Remove the network in the dialog */
function removeNetwork() {
    const net = removeTarget.value;
    if (!net) {
        return;
    }
    working.value = "remove";
    root.emitAgent(endpoint.value, "removeNetwork", net.name, (res: { ok: boolean; msg?: string }) => {
        working.value = "";
        root.toastRes(res);
        if (res.ok) {
            removeTarget.value = null;
            load();
        }
    });
}

// Prune
const showPrune = ref(false);

/** Remove every unused network */
function prune() {
    working.value = "prune";
    root.emitAgent(endpoint.value, "pruneNetworks", (res: { ok: boolean; msg?: string; removed?: string[] }) => {
        working.value = "";
        if (res.ok) {
            const count = res.removed?.length ?? 0;
            root.toastSuccess(t("prunedNetworks", [ count ], count));
            showPrune.value = false;
            load();
        } else {
            root.toastRes(res);
        }
    });
}
</script>

<style scoped lang="scss">

.networks-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.networks-page__title {
    margin: 0;
    font-size: var(--dk-font-size-xl, 1.5rem);
}

.networks-toolbar {
    flex-wrap: wrap;
}

.networks-toolbar__search {
    position: relative;
    flex: 0 1 280px;

    input {
        padding-left: 28px;
    }

    @media (max-width: 575.98px) {
        flex: 1 1 100%;
    }
}

.networks-toolbar__search-icon {
    position: absolute;
    top: 50%;
    left: 10px;
    transform: translateY(-50%);
    color: var(--dk-color-placeholder);
    font-size: var(--dk-font-size-xs);
}

.networks-toolbar__spacer {
    flex: 1 1 auto;
}

.networks-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--dk-font-size-md);

    th,
    td {
        padding: var(--dk-space-3) var(--dk-space-4);
        border-top: 1px solid var(--dk-color-border);
        text-align: left;
        vertical-align: middle;
    }

    thead th {
        padding-top: var(--dk-space-2);
        padding-bottom: var(--dk-space-2);
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
        white-space: nowrap;
    }

    tbody tr:hover {
        background-color: var(--dk-color-hover);
    }
}

.networks-table__name {
    max-width: 300px;
    font-weight: normal;
}

.networks-table__subnet {
    font-size: var(--dk-font-size-sm);
    white-space: nowrap;
}

.networks-table__actions {
    width: 1%;
    text-align: right;
    white-space: nowrap;
}

.networks-mono {
    font-family: var(--dk-font-mono);
}

.networks-muted {
    color: var(--dk-color-text-muted);
}

.net-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 1px 8px;
    border-radius: var(--dk-radius-pill);
    background: var(--dk-color-hover);
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-xs);
    font-weight: 500;
    white-space: nowrap;
}

.net-status__dot {
    width: 7px;
    height: 7px;
    border: 1.5px solid var(--dk-color-status-inactive);
    border-radius: 50%;
}

.net-status--inUse .net-status__dot {
    border-color: var(--dk-color-status-active);
    background: var(--dk-color-status-active);
}

.net-status--unused {
    background: color-mix(in srgb, var(--dk-color-warning, #d97706) 16%, transparent);

    .net-status__dot {
        border-style: dashed;
        border-color: var(--dk-color-warning, #d97706);
    }
}

.networks-form {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-3);
}

.networks-form__row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--dk-space-3);

    @media (max-width: 575.98px) {
        grid-template-columns: 1fr;
    }
}

.networks-code {
    padding: 1px 5px;
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-strong);
    font-size: 0.9em;
    word-break: break-all;
}

.networks-prune-list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-1) var(--dk-space-2);
    margin: 0 0 var(--dk-space-3);
    padding: 0;
    list-style: none;
}

.network-cards {
    margin: 0;
    padding: var(--dk-space-3);
    list-style: none;
}

.network-card {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-2);
    padding: var(--dk-space-3);
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-sm);

    & + & {
        margin-top: var(--dk-space-2);
    }
}

.network-card__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3);
    min-width: 0;
}

.network-card__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}
</style>
