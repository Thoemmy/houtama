<template>
    <div :class="classes">
        <div v-if="! $root.socketIO.connected && ! $root.socketIO.firstConnect" class="lost-connection">
            <div class="container-fluid">
                {{ $root.socketIO.connectionErrorMsg }}
                <div v-if="$root.socketIO.showReverseProxyGuide">
                    {{ $t("reverseProxyMsg1") }} <a href="https://github.com/louislam/uptime-kuma/wiki/Reverse-Proxy" target="_blank">{{ $t("reverseProxyMsg2") }}</a>
                </div>
            </div>
        </div>

        <!-- Desktop: icon rail -->
        <nav v-if="! $root.isMobile && $root.loggedIn" class="rail" :aria-label="$t('Navigation')">
            <router-link to="/" class="rail__logo" :title="'Kontama'">
                <img width="32" height="32" src="/icon.svg" alt="" aria-hidden="true">
                <span class="visually-hidden">Kontama</span>
            </router-link>

            <router-link v-for="item in railItems" :key="item.to" :to="item.to" class="rail__item" active-class="" exact-active-class="" :class="{ active: item.active }" :title="item.label" :aria-label="item.label" :aria-current="item.active ? 'page' : undefined">
                <font-awesome-icon :icon="item.icon" aria-hidden="true" />
            </router-link>

            <DkMenu class="rail__account" menu-class="rail__menu" :aria-label="$t('account')">
                <template #trigger="{ attrs, toggle }">
                    <button type="button" class="rail__avatar" v-bind="attrs" :title="$root.username ?? $t('account')" :aria-label="$root.username ?? $t('account')" @click="toggle">
                        {{ $root.usernameFirstChar }}
                    </button>
                </template>

                <li role="none">
                    <i18n-t v-if="$root.username != null" tag="span" keypath="signedInDisp" class="dropdown-item-text">
                        <strong>{{ $root.username }}</strong>
                    </i18n-t>
                    <span v-if="$root.username == null" class="dropdown-item-text">{{ $t("signedInDispDisabled") }}</span>
                </li>

                <DkMenuDivider />

                <DkMenuItem to="/settings/general" icon="cog">
                    {{ $t("Settings") }}
                </DkMenuItem>

                <DkMenuItem icon="sign-out-alt" @click="$root.logout">
                    {{ $t("Logout") }}
                </DkMenuItem>
            </DkMenu>
        </nav>

        <!-- Mobile header -->
        <header v-if="$root.isMobile" class="mobile-header">
            <router-link to="/" class="mobile-header__brand text-decoration-none">
                <img width="28" height="28" src="/icon.svg" alt="" aria-hidden="true">
                <span class="title">Kontama</span>
            </router-link>
            <button v-if="$root.loggedIn" type="button" class="mobile-header__search" :aria-label="$t('commandPalette')" @click="openPalette">
                <font-awesome-icon icon="search" />
            </button>
        </header>

        <main :class="{ 'with-rail': ! $root.isMobile && $root.loggedIn }">
            <div v-if="$root.socketIO.connecting" class="container mt-5">
                <h4>{{ $t("connecting...") }}</h4>
            </div>

            <router-view v-if="$root.loggedIn" />
            <Login v-if="! $root.loggedIn && $root.allowLoginDialog" />
        </main>

        <!-- Mobile tab bar -->
        <nav v-if="$root.isMobile && $root.loggedIn && !isStackPage" class="bottom-nav" :aria-label="$t('Navigation')">
            <router-link to="/stacks" :class="{ active: isStacksRoute }">
                <div><font-awesome-icon icon="layer-group" /></div>
                {{ $t("stacks") }}
            </router-link>
            <router-link to="/" active-class="dk-parent-active">
                <div><font-awesome-icon icon="home" /></div>
                {{ $t("home") }}
            </router-link>
            <router-link to="/images">
                <div><font-awesome-icon icon="cubes" /></div>
                {{ $t("images") }}
            </router-link>
            <router-link to="/volumes" :class="{ active: $route.path.startsWith('/networks') || $route.path.startsWith('/volumes/') || $route.path.startsWith('/backups') }">
                <div><font-awesome-icon icon="hard-drive" /></div>
                {{ $t("volumes") }}
            </router-link>
            <router-link v-if="$root.can('admin')" to="/console">
                <div><font-awesome-icon icon="terminal" /></div>
                {{ $t("console") }}
            </router-link>
            <router-link to="/settings">
                <div><font-awesome-icon icon="cog" /></div>
                {{ $t("Settings") }}
            </router-link>
        </nav>

        <CommandPalette v-if="$root.loggedIn" ref="palette" />
        <EnforcementDialog v-if="$root.loggedIn" />
    </div>
</template>

<script>
import Login from "../components/Login.vue";
import CommandPalette from "../components/palette/CommandPalette.vue";
import DkMenu from "../components/ui/DkMenu.vue";
import DkMenuItem from "../components/ui/DkMenuItem.vue";
import DkMenuDivider from "../components/ui/DkMenuDivider.vue";

export default {

    components: {
        Login,
        CommandPalette,
        DkMenu,
        DkMenuItem,
        DkMenuDivider,
    },

    data() {
        return {

        };
    },

    computed: {

        // Theme or Mobile
        classes() {
            const classes = {};
            classes[this.$root.theme] = true;
            classes["mobile"] = this.$root.isMobile;
            return classes;
        },

        /** The stack list and stack pages, for the mobile "Stacks" tab */
        isStacksRoute() {
            return this.$route.path === "/stacks" || this.$route.path.startsWith("/compose") || this.$route.path.startsWith("/templates");
        },

        /** A stack's page: on phones its action bar takes the tab bar's place, and "Stacks" leads back */
        isStackPage() {
            return this.$route.path.startsWith("/compose");
        },

        /** Pages in the desktop icon rail */
        railItems() {
            const path = this.$route.path;
            return [
                {
                    to: "/",
                    icon: "home",
                    label: this.$t("home"),
                    active: path === "/",
                },
                {
                    to: "/stacks",
                    icon: "layer-group",
                    label: this.$t("stacks"),
                    active: path === "/stacks" || path.startsWith("/compose") || path.startsWith("/terminal") || path.startsWith("/templates"),
                },
                {
                    to: "/images",
                    icon: "cubes",
                    label: this.$t("images"),
                    active: path.startsWith("/images"),
                },
                {
                    to: "/volumes",
                    icon: "hard-drive",
                    label: this.$t("volumes"),
                    active: path.startsWith("/volumes"),
                },
                {
                    to: "/networks",
                    icon: "network-wired",
                    label: this.$t("networks"),
                    active: path.startsWith("/networks"),
                },
                {
                    to: "/backups",
                    icon: "box-archive",
                    label: this.$t("backups"),
                    active: path.startsWith("/backups"),
                },
                {
                    to: "/security",
                    icon: "shield-halved",
                    label: this.$t("Security"),
                    active: path.startsWith("/security"),
                },
                {
                    to: "/logs",
                    icon: "list",
                    label: this.$t("logsTitle"),
                    active: path.startsWith("/logs"),
                },
                // The host's own shell: admins only
                ...(this.$root.can("admin") ? [{
                    to: "/console",
                    icon: "terminal",
                    label: this.$t("console"),
                    active: path.startsWith("/console"),
                }] : []),
                {
                    to: "/settings/general",
                    icon: "cog",
                    label: this.$t("Settings"),
                    active: path.startsWith("/settings"),
                },
            ];
        },

    },

    watch: {

    },

    mounted() {

    },

    beforeUnmount() {

    },

    methods: {
        openPalette() {
            this.$refs.palette?.open();
        },
    },

};
</script>

<style lang="scss" scoped>
// Desktop: a fixed icon rail on the left, the page beside it
$rail-width: 64px;

.rail {
    z-index: var(--dk-z-nav);
    position: fixed;
    inset: 0 auto 0 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--dk-space-2);
    width: $rail-width;
    padding: var(--dk-space-3) 0;
    border-right: 1px solid var(--dk-color-rail-border);
    background-color: var(--dk-color-rail-bg);
}

.rail__logo {
    display: flex;
    margin-bottom: var(--dk-space-3);

    img {
        pointer-events: none;
    }
}

.rail__item {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: var(--dk-radius-sm);
    color: var(--dk-color-rail-icon);
    font-size: 18px;
    transition: background-color var(--dk-duration-fast), color var(--dk-duration-fast);

    &:hover {
        background-color: var(--dk-color-rail-hover);
        color: var(--dk-color-rail-icon-strong);
    }

    &.active {
        background-color: var(--dk-color-rail-active);
        color: var(--dk-color-accent);
    }
}

.rail__account {
    margin-top: auto;
}

.rail__avatar {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border: 1px solid #2a3d58;
    border-radius: 50%;
    background-color: var(--dk-color-rail-hover);
    color: var(--dk-color-rail-icon-strong);
    font-size: var(--dk-font-size-sm);
    font-weight: 600;

    &:hover,
    &[aria-expanded="true"] {
        border-color: var(--dk-color-accent);
    }
}

// The account menu opens to the right of the avatar, bottom-aligned
.rail__account :deep(.rail__menu[data-bs-popper]) {
    top: auto;
    bottom: 0;
    left: calc(100% + var(--dk-space-3));
    margin: 0;
    border-radius: var(--dk-radius-md);
    overflow: hidden;
    padding: 0;

    .dropdown-divider {
        margin: 0;
    }

    .dropdown-item-text {
        display: block;
        padding: 0.7rem 1rem;
        font-size: var(--dk-font-size-md);
        white-space: nowrap;
    }

    .dropdown-item {
        padding: 0.6rem 1rem;
    }
}

main {
    min-height: 100vh;

    &.with-rail {
        margin-left: $rail-width;
    }

    // Room for the tab bar
    .mobile & {
        min-height: calc(100vh - 160px);
        padding-bottom: calc(76px + env(safe-area-inset-bottom));
    }
}

.bottom-nav {
    z-index: var(--dk-z-nav);
    position: fixed;
    bottom: 0;
    height: calc(60px + env(safe-area-inset-bottom));
    width: 100%;
    left: 0;
    background-color: var(--dk-color-surface);
    box-shadow: var(--dk-shadow-nav);
    display: flex;
    text-align: center;
    white-space: nowrap;
    padding: 0 6px env(safe-area-inset-bottom);

    a {
        flex: 1 1 0;
        min-width: 0;
        text-align: center;
        display: block;
        height: 100%;
        padding: 8px 4px 0;
        font-size: var(--dk-font-size-sm);
        color: var(--dk-color-text-muted);
        overflow: hidden;
        text-decoration: none;

        &.router-link-exact-active, &.active {
            color: var(--dk-color-accent);
            font-weight: bold;
        }

        div {
            font-size: var(--dk-font-size-lg);
        }
    }
}

.mobile-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-3);
    background-color: var(--dk-color-surface-header);
}

.mobile-header__brand {
    display: flex;
    align-items: center;
    gap: var(--dk-space-2);
    font-size: var(--dk-font-size-lg);

    img {
        pointer-events: none;
    }

    .title {
        color: var(--dk-color-text-strong);
        font-weight: bold;
    }
}

.mobile-header__search {
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: var(--dk-radius-sm);
    background-color: var(--dk-color-surface-sunken);
    color: var(--dk-color-text);
}

.lost-connection {
    padding: 5px;
    background-color: var(--dk-color-connection-lost);
    color: white;
    position: fixed;
    width: 100%;
    z-index: var(--dk-z-banner);
}
</style>
