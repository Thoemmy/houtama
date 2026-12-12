<template>
    <transition name="slide-fade" appear>
        <div class="stack-page" :style="{ '--output-space': `${outputSpace}px` }">
            <div v-if="$root.isMobile" class="mobile-top">
                <router-link to="/stacks" class="mobile-back">
                    <font-awesome-icon icon="chevron-left" aria-hidden="true" /> {{ $t("stacks") }}
                </router-link>
                <StackToolbar v-if="stack.isManagedByKontama && !isEditMode && !processing" layout="menu" />
            </div>

            <StackHeader />

            <template v-if="stack.isManagedByKontama">
                <!-- Viewing: tabs -->
                <template v-if="!isEditMode">
                    <StackTabs />

                    <div v-if="currentTab === 'overview'" id="stack-panel-overview" role="tabpanel" aria-labelledby="stack-tab-overview">
                        <StackServices />
                        <StackGit />
                        <StackResources />
                        <StackDetails />
                    </div>

                    <div v-if="currentTab === 'storage'" id="stack-panel-storage" role="tabpanel" aria-labelledby="stack-tab-storage">
                        <LazyStackFiles />
                    </div>

                    <div v-if="currentTab === 'compose'" id="stack-panel-compose" role="tabpanel" aria-labelledby="stack-tab-compose">
                        <LazyStackEditors />
                    </div>

                    <div v-if="currentTab === 'terminal'" id="stack-panel-terminal" role="tabpanel" aria-labelledby="stack-tab-terminal">
                        <LazyStackShell />
                    </div>
                </template>

                <!-- Logs: always mounted, so lines keep coming in while other tabs are open -->
                <div v-show="!isEditMode && currentTab === 'logs'" id="stack-panel-logs" role="tabpanel" aria-labelledby="stack-tab-logs">
                    <StackLogs v-if="stack.name" :key="combinedTerminalName" :name="combinedTerminalName" :endpoint="endpoint" />
                </div>

                <!-- Editing, and the files changed on the host meanwhile (a Git sync, another browser) -->
                <div v-if="isEditMode && hostChanged" class="host-changed" role="alert">
                    <font-awesome-icon icon="triangle-exclamation" aria-hidden="true" />
                    <span>{{ $t("filesChangedWhileEditing") }}</span>
                    <span class="host-changed__actions">
                        <DkButton size="sm" variant="outline-neutral" @click="hostChanged = false">{{ $t("keepEditing") }}</DkButton>
                        <DkButton size="sm" variant="outline-neutral" icon="rotate" @click="discardStack">{{ $t("loadNewVersion") }}</DkButton>
                    </span>
                </div>

                <!-- Editing: services, files and a form for the selection -->
                <LazyStackEditor v-if="isEditMode" />
            </template>

            <div v-if="!stack.isManagedByKontama && !processing" class="dk-panel dk-panel__body">
                {{ $t("stackNotManagedByMsg") }}
            </div>

            <!-- Phones: the main actions, pinned at the bottom in place of the tab bar -->
            <StackToolbar v-if="$root.isMobile && stack.isManagedByKontama" layout="bar" class="action-bar" />

            <UpdateDialog v-model="showUpdateDialog" :stack-name="stack.name ?? ''" :volumes="updateVolumes" @confirm="runUpdate" />

            <!-- Output of deploy, start, stop, ...: a drawer at the bottom -->
            <section v-show="showProgressTerminal" ref="output" class="output" :class="{ 'output--open': outputOpen }" :aria-label="$t('deployOutput')">
                <button type="button" class="output__head" :aria-expanded="outputOpen ? 'true' : 'false'" aria-controls="deploy-output" @click="toggleOutput">
                    <font-awesome-icon v-if="processing" icon="spinner" spin aria-hidden="true" />
                    <font-awesome-icon v-else icon="terminal" aria-hidden="true" />
                    <span class="output__title">{{ $t("deployOutput") }}</span>
                    <span v-if="processing" class="output__state">{{ $t("running") }}</span>
                    <font-awesome-icon :icon="outputOpen ? 'chevron-down' : 'chevron-up'" class="ms-auto" aria-hidden="true" />
                </button>
                <div v-show="outputOpen" id="deploy-output" class="output__body">
                    <ProgressTerminal
                        ref="progressTerminal"
                        class="output__terminal"
                        :name="terminalName"
                        :endpoint="endpoint"
                        :rows="progressTerminalRows"
                        @has-data="onProgressData"
                    ></ProgressTerminal>
                </div>
            </section>
        </div>
    </transition>
</template>

<script>
import {
    getCombinedTerminalName,
    getComposeTerminalName,
    PROGRESS_TERMINAL_ROWS,
    RUNNING,
    withManagedFlag
} from "../../../common/util-common";
import { copyYAMLComments, envsubstYAML } from "../../../common/compose-yaml";
import { parseDocument, Document } from "yaml";
import StackHeader from "../components/stack/StackHeader.vue";
import StackLogs from "../components/stack/StackLogs.vue";
import StackTabs from "../components/stack/StackTabs.vue";
import StackServices from "../components/stack/StackServices.vue";
import StackDetails from "../components/stack/StackDetails.vue";
import StackResources from "../components/stack/StackResources.vue";
import StackToolbar from "../components/stack/StackToolbar.vue";
import StackGit from "../components/git/StackGit.vue";
import UpdateDialog from "../components/stack/UpdateDialog.vue";
import { countChanges, diffLines } from "../components/stack/diff";
import { normalizeRef, withTag } from "../components/images/images";
import { STACK_CONTEXT, createStackContext } from "../components/stack/context";
import { registerCommands } from "../components/palette/commands";
import { handleBlocked } from "../components/enforcement/enforcement";
import dotenv from "dotenv";
import { defineAsyncComponent, ref } from "vue";

// Code editor (CodeMirror) and terminal (xterm) are big: load them with the
// tab that shows them. The names differ from the files, so the component
// auto-import does not turn them back into static imports.
const LazyStackEditors = defineAsyncComponent(() => import("../components/stack/StackEditors.vue"));
const LazyStackEditor = defineAsyncComponent(() => import("../components/stack/StackEditor.vue"));
const LazyStackShell = defineAsyncComponent(() => import("../components/stack/StackShell.vue"));
const LazyStackFiles = defineAsyncComponent(() => import("../components/stack/StackFiles.vue"));
// The deploy output: loaded after the page is shown, not before
const ProgressTerminal = defineAsyncComponent(() => import("../components/Terminal.vue"));

const template = `
services:
  nginx:
    image: nginx:latest
    restart: unless-stopped
    ports:
      - "8080:80"
`;
const envDefault = "# VARIABLE=value #comment";

let yamlErrorTimeout = null;

let serviceStatusTimeout = null;
let dockerStatsTimeout = null;

export default {
    components: {
        StackHeader,
        StackTabs,
        StackServices,
        StackDetails,
        StackResources,
        LazyStackShell,
        LazyStackEditors,
        LazyStackEditor,
        ProgressTerminal,
        StackToolbar,
        StackLogs,
        UpdateDialog,
        LazyStackFiles,
        StackGit,
    },
    provide() {
        // Shared state for the section components, see components/stack/context.ts
        return {
            [STACK_CONTEXT]: createStackContext(this),
        };
    },
    beforeRouteUpdate(to, from, next) {
        // Switching tabs only changes the query: stay on the page
        if (to.path === from.path) {
            next();
            return;
        }
        this.exitConfirm(next);
    },
    beforeRouteLeave(to, from, next) {
        this.exitConfirm(next);
    },
    setup() {
        // Set by the code editors (StackEditors) through the stack context
        const editorFocus = ref(false);
        return { editorFocus };
    },
    yamlDoc: null,  // For keeping the yaml comments
    data() {
        return {
            jsonConfig: {},
            envsubstJSONConfig: {},
            yamlError: "",
            processing: true,
            showProgressTerminal: false,
            progressTerminalRows: PROGRESS_TERMINAL_ROWS,
            stack: {

            },
            serviceStatusList: {},
            dockerStats: {},
            isEditMode: false,
            /** Update dialog, shown when the stack has volumes that can be backed up first */
            showUpdateDialog: false,
            updateVolumes: [],
            submitted: false,
            stopServiceStatusTimeout: false,
            stopDockerStatsTimeout: false,
            /** compose.yaml and .env when editing started */
            original: {
                yaml: "",
                env: "",
            },
            /** Whether the deploy output drawer is open */
            outputOpen: false,
            /** Height the drawer takes at the bottom, so the logs fit above it */
            outputSpace: 0,
            /** Where the stack stands against Git, when it is loaded from a repository */
            gitStatus: null,
            /** compose.yaml and .env as the host had them when loaded or last saved from here */
            hostFiles: null,
            /** The host's files changed while editing */
            hostChanged: false,
            /** The files changed while something ran: look once it is done */
            hostCheckPending: false,
        };
    },
    computed: {
        /** Tabs outside edit mode */
        tabs() {
            return [
                {
                    value: "overview",
                    label: this.$t("overview"),
                },
                {
                    value: "logs",
                    label: this.$t("logs"),
                },
                {
                    value: "storage",
                    label: this.$t("storage"),
                },
                {
                    value: "compose",
                    label: this.$t("compose"),
                },
                // Container shells: editors and admins
                ...(this.$root.can("editor") ? [{
                    value: "terminal",
                    label: this.$t("terminal"),
                }] : []),
            ];
        },

        /** The open tab, from ?tab= */
        currentTab() {
            // Older links: ?tab=files is Storage now, ?tab=env is part of Compose
            const tab = { files: "storage",
                env: "compose" }[this.$route.query.tab] ?? this.$route.query.tab;
            return this.tabs.some(item => item.value === tab) ? tab : "overview";
        },

        /** Service for the Terminal tab, from ?service= */
        shellService() {
            const service = this.$route.query.service;
            return typeof service === "string" ? service : "";
        },

        /** Changed lines in both files since editing started */
        changeCount() {
            if (!this.isEditMode) {
                return 0;
            }
            return countChanges(diffLines(this.original.yaml, this.stack.composeYAML ?? ""))
                + countChanges(diffLines(this.original.env, this.stack.composeENV ?? ""));
        },

        endpointDisplay() {
            return this.$root.endpointDisplayFunction(this.endpoint);
        },

        isAdd() {
            return this.$route.path === "/compose" && !this.submitted;
        },

        /**
         * Get the stack from the global stack list, because it may contain more real-time data like status
         * @return {*}
         */
        globalStack() {
            return this.$root.completeStackList[this.stack.name + "_" + this.endpoint];
        },

        status() {
            return this.globalStack?.status;
        },

        /** behind/drift/error from the stack list, as one value to watch */
        /** Moves when the compose file or .env changes on the host */
        filesVersion() {
            return this.globalStack?.filesVersion;
        },

        gitSummaryKey() {
            return JSON.stringify(this.globalStack?.git ?? null);
        },

        active() {
            return this.status === RUNNING;
        },

        terminalName() {
            if (!this.stack.name) {
                return "";
            }
            return getComposeTerminalName(this.endpoint, this.stack.name);
        },

        combinedTerminalName() {
            if (!this.stack.name) {
                return "";
            }
            return getCombinedTerminalName(this.endpoint, this.stack.name);
        },

        networks() {
            return this.jsonConfig.networks;
        },

        endpoint() {
            return this.stack.endpoint || this.$route.params.endpoint || "";
        },

        url() {
            if (this.stack.endpoint) {
                return `/compose/${this.stack.name}/${this.stack.endpoint}`;
            } else {
                return `/compose/${this.stack.name}`;
            }
        },
    },
    watch: {
        /** The server's view of the stack against Git changed (fetch, sync, a save): load the details again */
        gitSummaryKey(value, old) {
            if (value !== old && !this.isAdd) {
                this.loadGitStatus();
            }
        },

        "stack.composeYAML": {
            handler() {
                if (this.editorFocus) {
                    console.debug("yaml code changed");
                    this.yamlCodeChange();
                }
            },
            deep: true,
        },

        "stack.composeENV": {
            handler() {
                if (this.editorFocus) {
                    console.debug("env code changed");
                    this.yamlCodeChange();
                }
            },
            deep: true,
        },

        jsonConfig: {
            handler() {
                if (!this.editorFocus) {
                    console.debug("jsonConfig changed");

                    let doc = new Document(this.jsonConfig);

                    // Stick back the yaml comments
                    if (this.yamlDoc) {
                        copyYAMLComments(doc, this.yamlDoc);
                    }

                    this.stack.composeYAML = doc.toString();
                    this.yamlDoc = doc;
                }
            },
            deep: true,
        },

        isEditMode(editing) {
            if (editing) {
                this.snapshot();
            } else {
                this.hostChanged = false;
            }
        },

        filesVersion(value, old) {
            if (value !== old && old !== undefined && !this.isAdd && this.hostFiles) {
                this.checkHostFiles();
            }
        },

        processing(busy) {
            if (!busy && this.hostCheckPending) {
                this.checkHostFiles();
            }
        },
    },
    mounted() {
        if (this.isAdd) {
            this.processing = false;
            this.isEditMode = true;

            let composeYAML;
            let composeENV;

            if (this.$root.composeTemplate) {
                composeYAML = this.$root.composeTemplate;
                this.$root.composeTemplate = "";
            } else {
                composeYAML = template;
            }
            if (this.$root.envTemplate) {
                composeENV = this.$root.envTemplate;
                this.$root.envTemplate = "";
            } else {
                composeENV = envDefault;
            }

            // Default Values; an app template can name the stack and pick the host
            this.stack = {
                name: this.$root.stackNameTemplate || "",
                composeYAML,
                composeENV,
                isManagedByKontama: true,
                endpoint: this.$root.endpointTemplate || "",
            };
            this.$root.stackNameTemplate = "";
            this.$root.endpointTemplate = "";

            this.yamlCodeChange();
            this.snapshot();

        } else {
            this.stack.name = this.$route.params.stackName;
            this.loadStack();
        }

        this.requestServiceStatus();
        this.requestDockerStats();

        this.unregisterCommands = registerCommands(() => this.paletteCommands());

        // The drawer's height (0 while hidden), for the logs terminal's height
        this.outputObserver = new ResizeObserver(() => {
            const el = this.$refs.output;
            const space = el && el.offsetHeight > 0 ? el.offsetHeight + 16 : 0;
            if (space !== this.outputSpace) {
                this.outputSpace = space;
            }
        });
        if (this.$refs.output) {
            this.outputObserver.observe(this.$refs.output);
        }
    },
    unmounted() {
        this.unregisterCommands?.();
        this.outputObserver?.disconnect();
    },
    methods: {
        /**
         * Open a tab; it goes in the address, so it survives a reload and
         * the back button returns to the previous tab
         * @param {string} tab Tab value
         * @param {object} query Extra query values, e.g. service
         * @returns {void}
         */
        showTab(tab, query = {}) {
            const next = tab === "overview" ? { ...query } : {
                tab,
                ...query,
            };
            this.$router.push({
                path: this.$route.path,
                query: next,
            });
        },

        /** Remember the files as they are now, as the base for the change count and the diff */
        snapshot() {
            // After the watchers: loading rewrites the YAML from the parsed config once
            this.$nextTick(() => {
                this.original = {
                    yaml: this.stack.composeYAML ?? "",
                    env: this.stack.composeENV ?? "",
                };
            });
        },

        /** The progress terminal got output: show the drawer, open */
        onProgressData() {
            this.showProgressTerminal = true;
            this.submitted = true;
            this.openOutput();
        },

        /** An action started: show the drawer, so its output can be followed */
        revealOutput() {
            this.showProgressTerminal = true;
            this.openOutput();
        },

        openOutput() {
            this.outputOpen = true;
            this.$nextTick(() => this.$refs.progressTerminal?.fit());
        },

        toggleOutput() {
            if (this.outputOpen) {
                this.outputOpen = false;
            } else {
                this.openOutput();
            }
        },

        /**
         * Actions for the command palette, matching the toolbar
         * @returns {object[]} Commands, see components/palette/commands.ts
         */
        paletteCommands() {
            if (!this.stack.isManagedByKontama || this.processing || !this.$root.can("editor")) {
                return [];
            }

            const hint = this.stack.name;
            const command = (id, label, icon, run) => ({
                id: `stack:${id}`,
                section: "actions",
                label,
                hint,
                icon,
                run,
            });

            if (this.isEditMode) {
                return [
                    command("deploy", this.$t("deployStack"), "rocket", this.deployStack),
                    command("save", this.$t("saveStackDraft"), "save", this.saveStack),
                    ...(this.isAdd ? [] : [ command("discard", this.$t("discardStack"), "undo", this.discardStack) ]),
                ];
            }

            const commands = [ command("edit", this.$t("editStack"), "pen", this.enableEditMode) ];
            if (this.active) {
                commands.push(command("restart", this.$t("restartStack"), "rotate", this.restartStack));
            } else {
                commands.push(command("start", this.$t("startStack"), "play", this.startStack));
            }
            commands.push(command("update", this.$t("updateStack"), "cloud-arrow-down", this.updateStack));
            if (this.active) {
                commands.push(command("stop", this.$t("stopStack"), "stop", this.stopStack));
            }
            commands.push(command("down", this.$t("downStack"), "stop", this.downStack));

            if (this.active) {
                for (const serviceName of Object.keys(this.jsonConfig.services ?? {})) {
                    commands.push(command(`restart-service:${serviceName}`, this.$t("paletteRestartService", [ serviceName ]), "rotate", () => this.restartService(serviceName)));
                    commands.push(command(`shell:${serviceName}`, this.$t("openShellIn", [ serviceName ]), "terminal", () => this.showTab("terminal", { service: serviceName })));
                }
            }

            for (const tab of this.tabs) {
                if (tab.value !== this.currentTab) {
                    commands.push(command(`tab:${tab.value}`, this.$t("paletteShowTab", [ tab.label ]), "chevron-right", () => this.showTab(tab.value)));
                }
            }
            return commands;
        },

        startServiceStatusTimeout() {
            clearTimeout(serviceStatusTimeout);
            serviceStatusTimeout = setTimeout(async () => {
                this.requestServiceStatus();
            }, 5000);
        },

        startDockerStatsTimeout() {
            clearTimeout(dockerStatsTimeout);
            dockerStatsTimeout = setTimeout(async () => {
                this.requestDockerStats();
            }, 5000);
        },

        requestServiceStatus() {
            // Do not request if it is add mode
            if (this.isAdd) {
                return;
            }

            this.$root.emitAgent(this.endpoint, "serviceStatusList", this.stack.name, (res) => {
                if (res.ok) {
                    this.serviceStatusList = res.serviceStatusList;
                }
                if (!this.stopServiceStatusTimeout) {
                    this.startServiceStatusTimeout();
                }
            });
        },

        requestDockerStats() {
            this.$root.emitAgent(this.endpoint, "dockerStats", (res) => {
                if (res.ok) {
                    this.dockerStats = res.dockerStats;
                }
                if (!this.stopDockerStatsTimeout) {
                    this.startDockerStatsTimeout();
                }
            });
        },

        exitConfirm(next) {
            if (this.isEditMode) {
                if (confirm(this.$t("confirmLeaveStack"))) {
                    this.exitAction();
                    next();
                } else {
                    next(false);
                }
            } else {
                this.exitAction();
                next();
            }
        },

        exitAction() {
            console.log("exitAction");
            this.stopServiceStatusTimeout = true;
            this.stopDockerStatsTimeout = true;
            clearTimeout(serviceStatusTimeout);
            clearTimeout(dockerStatsTimeout);

            // Leave Combined Terminal
            console.debug("leaveCombinedTerminal", this.endpoint, this.stack.name);
            this.$root.emitAgent(this.endpoint, "leaveCombinedTerminal", this.stack.name, () => {});
        },

        bindTerminal() {
            this.$refs.progressTerminal?.bind(this.endpoint, this.terminalName);
        },

        /**
         * Load the stack from the host
         * @param {boolean} quiet Keep the toolbar (a reload because the files changed)
         */
        loadStack(quiet = false) {
            if (!quiet) {
                this.processing = true;
            }
            this.$root.emitAgent(this.endpoint, "getStack", this.stack.name, (res) => {
                if (res.ok) {
                    this.stack = withManagedFlag(res.stack);
                    this.hostFiles = {
                        yaml: res.stack.composeYAML ?? "",
                        env: res.stack.composeENV ?? "",
                    };
                    this.hostChanged = false;
                    this.yamlCodeChange();
                    this.snapshot();
                    if (!quiet) {
                        this.processing = false;
                        this.bindTerminal();
                    }
                    this.loadGitStatus();
                    // Opened with ?edit=1 (Edit in the Stacks table): straight to the editor.
                    // With ?retag=<image>&tag=<tag> (a newer version on the Images page)
                    // the image's tag is changed there, to review and deploy.
                    // Opened with ?update=1 (Images page): start the update.
                    const { edit, retag, tag, update } = this.$route.query;
                    if ((edit !== undefined || update !== undefined) && this.stack.isManagedByKontama) {
                        const query = { ...this.$route.query };
                        delete query.edit;
                        delete query.retag;
                        delete query.tag;
                        delete query.update;
                        this.$router.replace({ query });
                        if (edit !== undefined && this.$root.can("editor")) {
                            this.isEditMode = true;
                            if (typeof retag === "string" && typeof tag === "string") {
                                this.retagImage(retag, tag);
                            }
                        } else {
                            this.updateStack();
                        }
                    }
                } else if (!quiet) {
                    this.$root.toastRes(res);
                }
            });
        },

        /**
         * The files changed on the host. Viewing: show the new version. Editing:
         * say so, and keep the edits until the user chooses.
         */
        checkHostFiles() {
            if (this.processing) {
                this.hostCheckPending = true;
                return;
            }
            this.hostCheckPending = false;
            if (!this.isEditMode) {
                this.loadStack(true);
                return;
            }
            this.$root.emitAgent(this.endpoint, "getStack", this.stack.name, (res) => {
                if (!res.ok || !this.isEditMode || !this.hostFiles) {
                    return;
                }
                if ((res.stack.composeYAML ?? "") !== this.hostFiles.yaml || (res.stack.composeENV ?? "") !== this.hostFiles.env) {
                    this.hostChanged = true;
                }
            });
        },

        /** After saving from here: these are the host's files now */
        rememberSaved() {
            this.hostFiles = {
                yaml: this.stack.composeYAML ?? "",
                env: this.stack.composeENV ?? "",
            };
        },

        deployStack() {
            this.processing = true;
            this.revealOutput();

            if (!this.jsonConfig.services) {
                this.$root.toastError("No services found in compose.yaml");
                this.processing = false;
                return;
            }

            // Check if services is object
            if (typeof this.jsonConfig.services !== "object") {
                this.$root.toastError("Services must be an object");
                this.processing = false;
                return;
            }

            let serviceNameList = Object.keys(this.jsonConfig.services);

            // Set the stack name if empty, use the first container name
            if (!this.stack.name && serviceNameList.length > 0) {
                let serviceName = serviceNameList[0];
                let service = this.jsonConfig.services[serviceName];

                if (service && service.container_name) {
                    this.stack.name = service.container_name;
                } else {
                    this.stack.name = serviceName;
                }
            }

            this.bindTerminal();

            this.emitDeploy(false);
        },

        /**
         * Save and deploy
         * @param {boolean} force Deploy even when enforcement blocks images
         */
        emitDeploy(force) {
            this.processing = true;
            this.$root.emitAgent(this.stack.endpoint, "deployStack", this.stack.name, this.stack.composeYAML, this.stack.composeENV, this.isAdd, { force }, (res) => {
                if (this.gated(res, "deploy", () => this.emitDeploy(true))) {
                    // Saved, not deployed: the file on the server is the edited one
                    if (this.isAdd) {
                        this.rememberSaved();
                        this.isEditMode = false;
                        this.$router.push(this.url);
                    }
                    return;
                }

                if (res.ok) {
                    this.rememberSaved();
                    this.isEditMode = false;
                    this.$router.push(this.url);
                }
            });
        },

        saveStack() {
            this.processing = true;

            this.$root.emitAgent(this.stack.endpoint, "saveStack", this.stack.name, this.stack.composeYAML, this.stack.composeENV, this.isAdd, (res) => {
                this.processing = false;
                this.$root.toastRes(res);

                if (res.ok) {
                    this.rememberSaved();
                    this.isEditMode = false;
                    this.$router.push(this.url);
                }
            });
        },

        /**
         * @param {boolean} force Even when enforcement blocks images
         */
        startStack(force) {
            this.processing = true;
            this.revealOutput();

            this.$root.emitAgent(this.endpoint, "startStack", this.stack.name, { force: force === true }, (res) => {
                this.gated(res, "start", () => this.startStack(true));
            });
        },

        stopStack() {
            this.processing = true;
            this.revealOutput();

            this.$root.emitAgent(this.endpoint, "stopStack", this.stack.name, (res) => {
                this.processing = false;
                this.$root.toastRes(res);
            });
        },

        downStack() {
            this.processing = true;
            this.revealOutput();

            this.$root.emitAgent(this.endpoint, "downStack", this.stack.name, (res) => {
                this.processing = false;
                this.$root.toastRes(res);
            });
        },

        /**
         * @param {boolean} force Even when enforcement blocks images
         */
        restartStack(force) {
            this.processing = true;
            this.revealOutput();

            this.$root.emitAgent(this.endpoint, "restartStack", this.stack.name, { force: force === true }, (res) => {
                this.gated(res, "restart", () => this.restartStack(true));
            });
        },

        /**
         * Change an image's tag in compose.yaml, in the editor, for the user to
         * review and deploy. Only images written out are changed, not ones
         * built from variables.
         * @param {string} ref The image, as docker names it
         * @param {string} tag New tag
         */
        retagImage(ref, tag) {
            const wanted = normalizeRef(ref);
            const found = new Set();
            try {
                const services = parseDocument(this.stack.composeYAML).toJS()?.services ?? {};
                for (const service of Object.values(services)) {
                    const image = service?.image;
                    if (typeof image === "string" && !image.includes("$") && normalizeRef(image) === wanted) {
                        found.add(image);
                    }
                }
            } catch (e) {
                // An unreadable file: nothing found
            }
            let yaml = this.stack.composeYAML;
            let count = 0;
            for (const image of found) {
                const escaped = image.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                const line = new RegExp(`^(\\s*-?\\s*image:\\s*["']?)${escaped}(["']?\\s*(?:#.*)?)$`, "gm");
                yaml = yaml.replace(line, (all, before, after) => {
                    count++;
                    return before + withTag(image, tag) + after;
                });
            }
            if (count === 0) {
                this.$root.toastError(this.$t("updRetagNotFound", [ ref ]));
                return;
            }
            this.stack.composeYAML = yaml;
            this.yamlCodeChange();
            this.$root.toastSuccess(this.$t("updRetagged", [ tag, count ], count));
        },

        /** Update: when the stack has volumes, ask whether to back them up first */
        updateStack() {
            this.$root.emitAgent(this.endpoint, "stackVolumes", this.stack.name, (res) => {
                if (res.ok && res.volumes?.length > 0) {
                    this.updateVolumes = res.volumes;
                    this.showUpdateDialog = true;
                } else {
                    this.runUpdate(false);
                }
            });
        },

        /**
         * Pull and recreate
         * @param {boolean} backup Back up the stack's volumes first
         */
        runUpdate(backup, force) {
            this.processing = true;
            this.revealOutput();

            this.$root.emitAgent(this.endpoint, "updateStack", this.stack.name, { backup,
                force: force === true }, (res) => {
                this.gated(res, "update", () => this.runUpdate(backup, true));
            });
        },

        /**
         * Handle an answer to an action enforcement may block
         * @param {object} res Answer
         * @param {string} action deploy, start, restart or update
         * @param {Function} retry Repeat with force
         * @returns {boolean} Whether it was blocked
         */
        gated(res, action, retry) {
            this.processing = false;
            if (handleBlocked(res, action, retry)) {
                return true;
            }
            this.$root.toastRes(res);
            return false;
        },

        /** Where the stack stands against Git; null when it isn't linked */
        loadGitStatus() {
            if (this.isAdd || !this.stack.name) {
                this.gitStatus = null;
                return;
            }
            const name = this.stack.name;
            this.$root.emitAgent(this.endpoint, "gitStackStatus", name, (res) => {
                if (res.ok && name === this.stack.name) {
                    this.gitStatus = res.status ?? null;
                }
            });
        },

        /**
         * Fetch the stack's repository now, then show the new state
         * @param {Function} done Called when finished
         */
        refreshGit(done) {
            if (!this.gitStatus) {
                done?.();
                return;
            }
            this.$root.emitAgent(this.endpoint, "gitRefresh", this.gitStatus.repoId, (res) => {
                if (!res.ok) {
                    this.$root.toastRes(res);
                }
                this.loadGitStatus();
                done?.();
            });
        },

        /**
         * Write Git's files into the stack folder; with deploy, `compose up` afterwards
         * @param {boolean} deploy Deploy after syncing
         * @param {boolean} force Deploy even when enforcement blocks images
         */
        syncFromGit(deploy, force) {
            this.processing = true;
            if (deploy) {
                this.bindTerminal();
                this.revealOutput();
            }
            this.$root.emitAgent(this.endpoint, "gitSyncStack", this.stack.name, deploy, { force: force === true }, (res) => {
                this.loadStack();
                this.gated(res, "deploy", () => this.syncFromGit(deploy, true));
            });
        },

        deleteStack() {
            this.$root.emitAgent(this.endpoint, "deleteStack", this.stack.name, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.$router.push("/stacks");
                }
            });
        },

        discardStack() {
            this.loadStack();
            this.isEditMode = false;
        },

        yamlToJSON(yaml) {
            let doc = parseDocument(yaml);
            if (doc.errors.length > 0) {
                throw doc.errors[0];
            }

            const config = doc.toJS() ?? {};

            // Check data types
            // "services" must be an object
            if (!config.services) {
                config.services = {};
            }

            if (Array.isArray(config.services) || typeof config.services !== "object") {
                throw new Error("Services must be an object");
            }

            return {
                config,
                doc,
            };
        },

        yamlCodeChange() {
            try {
                let { config, doc } = this.yamlToJSON(this.stack.composeYAML);

                this.yamlDoc = doc;
                this.jsonConfig = config;

                let env = dotenv.parse(this.stack.composeENV);
                let envYAML = envsubstYAML(this.stack.composeYAML, env);
                this.envsubstJSONConfig = this.yamlToJSON(envYAML).config;

                clearTimeout(yamlErrorTimeout);
                this.yamlError = "";
            } catch (e) {
                clearTimeout(yamlErrorTimeout);

                if (this.yamlError) {
                    this.yamlError = e.message;

                } else {
                    yamlErrorTimeout = setTimeout(() => {
                        this.yamlError = e.message;
                    }, 3000);
                }
            }
        },

        enableEditMode() {
            if (!this.$root.can("editor")) {
                return;
            }
            this.isEditMode = true;
        },

        stackNameToLowercase() {
            this.stack.name = this.stack?.name?.toLowerCase();
        },

        startService(serviceName, force) {
            this.processing = true;

            this.$root.emitAgent(this.endpoint, "startService", this.stack.name, serviceName, { force: force === true }, (res) => {
                if (this.gated(res, "start", () => this.startService(serviceName, true))) {
                    return;
                }

                if (res.ok) {
                    this.requestServiceStatus(); // Refresh service status
                }
            });
        },

        stopService(serviceName) {
            this.processing = true;

            this.$root.emitAgent(this.endpoint, "stopService", this.stack.name, serviceName, (res) => {
                this.processing = false;
                this.$root.toastRes(res);

                if (res.ok) {
                    this.requestServiceStatus(); // Refresh service status
                }
            });
        },

        restartService(serviceName, force) {
            this.processing = true;

            this.$root.emitAgent(this.endpoint, "restartService", this.stack.name, serviceName, { force: force === true }, (res) => {
                if (this.gated(res, "restart", () => this.restartService(serviceName, true))) {
                    return;
                }

                if (res.ok) {
                    this.requestServiceStatus(); // Refresh service status
                }
            });
        },
    }
};
</script>

<style scoped lang="scss">
.host-changed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2) var(--dk-space-3);
    margin-bottom: var(--dk-space-3);
    padding: var(--dk-space-2) var(--dk-space-3);
    border: 1px solid color-mix(in srgb, var(--dk-color-status-warning) 50%, transparent);
    border-radius: var(--dk-radius-sm);
    background: color-mix(in srgb, var(--dk-color-status-warning) 14%, transparent);
    font-size: var(--dk-font-size-sm);
}

.host-changed__actions {
    display: flex;
    gap: var(--dk-space-2);
    margin-left: auto;
}

.mobile-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    margin-bottom: var(--dk-space-2);
}

.mobile-back {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-1);
    min-height: 44px;
    text-decoration: none;
}

// Phones: pinned to the bottom of the screen, where the tab bar is elsewhere
.action-bar {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: var(--dk-z-nav);
    padding: var(--dk-space-3) var(--dk-space-4) calc(var(--dk-space-3) + env(safe-area-inset-bottom));
    border-top: 1px solid var(--dk-color-border);
    background-color: var(--dk-color-surface);
    box-shadow: var(--dk-shadow-nav);
}

// Deploy output: a card that stays in view at the bottom of the content area
.output {
    position: sticky;
    bottom: var(--dk-space-4);
    z-index: 5;
    margin-top: var(--dk-space-5);
    overflow: hidden;
    border: 1px solid var(--dk-color-border-strong);
    border-radius: var(--dk-radius-md);
    background-color: var(--dk-color-surface);
    box-shadow: 0 8px 28px rgb(0 0 0 / 22%);
}

.output__head {
    display: flex;
    min-height: 40px;
    align-items: center;
    gap: var(--dk-space-2);
    width: 100%;
    padding: var(--dk-space-2) var(--dk-space-4);
    border: 0;
    background: transparent;
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-sm);
    text-align: left;
}

.output__title {
    font-weight: 600;
}

.output__state {
    color: var(--dk-color-text-muted);
}

.output__body {
    padding: 0 var(--dk-space-2) var(--dk-space-2);
    border-top: 1px solid var(--dk-color-border);
    padding-top: var(--dk-space-2);
}

.output__terminal {
    height: 220px;
    box-shadow: none;
}

@media (max-width: 767.98px) {
    .output__terminal {
        height: 160px;
    }

    .output {
        // Above the action bar
        bottom: calc(69px + var(--dk-space-2) + env(safe-area-inset-bottom));
    }
}

</style>
