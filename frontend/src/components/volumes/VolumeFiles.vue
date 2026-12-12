<template>
    <div class="volume-files">
        <p v-if="inUse" class="volume-files__warn" role="note">
            <font-awesome-icon icon="triangle-exclamation" aria-hidden="true" />
            {{ $t("volumeFilesInUse", [ runningUsers ]) }}
        </p>

        <div class="volume-files__panes">
            <!-- Tree -->
            <section class="dk-panel volume-files__tree-panel" :aria-label="$t('volumeFiles')">
                <header class="dk-panel__head volume-files__toolbar">
                    <span class="volume-files__where" :title="currentDir ? `/${currentDir}` : '/'">
                        <font-awesome-icon icon="folder-open" aria-hidden="true" /> /{{ currentDir }}
                    </span>
                    <span class="volume-files__buttons">
                        <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="file-circle-plus" :title="$t('newFile')" :aria-label="$t('newFileIn', [ '/' + currentDir ])" @click="openName('newFile')" />
                        <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="folder-plus" :title="$t('newFolder')" :aria-label="$t('newFolderIn', [ '/' + currentDir ])" @click="openName('newFolder')" />
                        <input ref="fileInput" type="file" multiple class="visually-hidden" tabindex="-1" aria-hidden="true" @change="pickUploads">
                        <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="upload" :disabled="!!uploading" :title="$t('uploadFiles')" :aria-label="$t('uploadFilesInto', [ '/' + currentDir ])" @click="fileInput?.click()" />
                        <DkButton size="sm" variant="outline-neutral" icon="download" :title="$t('downloadVolume')" :aria-label="$t('downloadVolume')" @click="download('')" />
                        <DkButton size="sm" variant="outline-neutral" icon="rotate" :title="$t('refresh')" :aria-label="$t('refresh')" @click="reloadAll" />
                    </span>
                </header>

                <div v-if="uploading" class="volume-files__upload" role="status">
                    <div class="volume-files__upload-text">
                        <span>{{ $t("uploadingFile", [ uploading.name ]) }}<template v-if="uploading.total > 1"> ({{ uploading.index }}/{{ uploading.total }})</template></span>
                        <span>{{ uploading.percent }}%</span>
                    </div>
                    <div class="volume-files__bar"><span :style="{ width: uploading.percent + '%' }" /></div>
                </div>

                <p v-if="!folders[''] || (folders[''].loading && !folders[''].entries)" class="dk-panel__empty">{{ $t("loading") }}</p>
                <p v-else-if="folders[''].error" class="dk-panel__empty">{{ folders[''].error }}</p>
                <p v-else-if="folders[''].entries?.length === 0" class="dk-panel__empty">{{ $t("volumeEmpty") }}</p>
                <ul v-else class="vf-tree" role="tree" :aria-label="$t('volumeFiles')">
                    <li
                        v-for="row in rows"
                        :key="row.entry.path"
                        class="vf-row"
                        :class="{ 'vf-row--selected': selected?.path === row.entry.path, 'vf-row--open': editor?.path === row.entry.path }"
                        :style="{ '--depth': row.depth }"
                        role="treeitem"
                        :aria-expanded="row.entry.type === 'dir' ? (open.has(row.entry.path) ? 'true' : 'false') : undefined"
                        :aria-selected="selected?.path === row.entry.path ? 'true' : 'false'"
                        :data-path="row.entry.path"
                    >
                        <button
                            v-if="row.entry.type === 'dir'"
                            type="button"
                            class="vf-row__toggle"
                            tabindex="-1"
                            :aria-label="$t(open.has(row.entry.path) ? 'collapseFolder' : 'expandFolder', [ row.entry.name ])"
                            @click="toggle(row.entry)"
                        >
                            <font-awesome-icon :icon="folders[row.entry.path]?.loading ? 'spinner' : open.has(row.entry.path) ? 'chevron-down' : 'chevron-right'" :spin="folders[row.entry.path]?.loading" aria-hidden="true" />
                        </button>
                        <span v-else class="vf-row__toggle" />
                        <button type="button" class="vf-row__main" @click="activate(row.entry)">
                            <font-awesome-icon :icon="row.entry.type === 'dir' ? (open.has(row.entry.path) ? 'folder-open' : 'folder') : row.entry.type === 'link' ? 'link' : 'file'" class="vf-row__icon" :class="`vf-row__icon--${row.entry.type}`" aria-hidden="true" />
                            <span class="vf-row__name">{{ row.entry.name }}</span>
                            <span v-if="row.entry.sizeBytes >= 0" class="vf-row__size">{{ formatBytes(row.entry.sizeBytes) }}</span>
                        </button>
                        <span class="vf-row__actions">
                            <button v-if="row.entry.type !== 'link'" type="button" class="vf-row__action" :title="$t('download')" :aria-label="`${$t('download')}: ${row.entry.path}`" @click="download(row.entry.path)">
                                <font-awesome-icon icon="download" aria-hidden="true" />
                            </button>
                            <button v-if="$root.can('editor')" type="button" class="vf-row__action" :title="$t('rename')" :aria-label="`${$t('rename')}: ${row.entry.path}`" @click="openRename(row.entry)">
                                <font-awesome-icon icon="i-cursor" aria-hidden="true" />
                            </button>
                            <button v-if="$root.can('editor')" type="button" class="vf-row__action vf-row__action--danger" :title="$t('delete')" :aria-label="`${$t('delete')}: ${row.entry.path}`" @click="deleteTarget = row.entry">
                                <font-awesome-icon icon="trash" aria-hidden="true" />
                            </button>
                        </span>
                    </li>
                </ul>
                <p v-if="truncatedAny" class="volume-files__note">{{ $t("volumeFolderTruncated") }}</p>
            </section>

            <!-- Editor -->
            <section ref="editorEl" class="dk-panel volume-files__editor" :class="{ 'volume-files__editor--empty': !editor }" :aria-label="$t('fileEditor')">
                <template v-if="editor">
                    <header class="dk-panel__head volume-files__editor-head">
                        <span class="volume-files__file" :title="editor.path">
                            {{ editor.path }}
                            <span v-if="dirty" class="volume-files__dot" :title="$t('fileChanged')"><span class="visually-hidden">{{ $t("fileChanged") }}</span></span>
                        </span>
                        <span v-if="editor.info" class="volume-files__meta">{{ formatBytes(editor.info.sizeBytes) }}</span>
                        <span class="volume-files__buttons">
                            <DkButton size="sm" variant="outline-neutral" icon="download" :title="$t('download')" :aria-label="`${$t('download')}: ${editor.path}`" @click="download(editor.path)" />
                            <template v-if="editable">
                                <DkButton size="sm" variant="outline-neutral" :disabled="!dirty || saving" @click="discard">{{ $t("discardChanges") }}</DkButton>
                                <DkButton size="sm" variant="primary" icon="floppy-disk" :disabled="!dirty" :loading="saving" @click="save">{{ $t("Save") }}</DkButton>
                            </template>
                        </span>
                    </header>
                    <p v-if="editor.loading" class="dk-panel__empty">{{ $t("loading") }}</p>
                    <p v-else-if="editor.error" class="dk-panel__empty">{{ editor.error }}</p>
                    <div v-else-if="editor.info && (editor.info.binary || editor.info.tooLarge)" class="dk-panel__empty volume-files__nopreview">
                        <p>{{ $t(editor.info.binary ? "fileIsBinary" : "fileTooLargeToEdit") }}</p>
                        <DkButton size="sm" variant="outline-neutral" icon="download" @click="download(editor.path)">{{ $t("download") }}</DkButton>
                    </div>
                    <div v-else class="volume-files__code" @keydown.ctrl.s.prevent="save" @keydown.meta.s.prevent="save">
                        <code-mirror v-model="editor.content" :extensions="extensions" minimal wrap="true" :dark="$root.isDark" tab="true" />
                    </div>
                </template>
                <p v-else class="dk-panel__empty volume-files__placeholder">{{ $t("selectFileToEdit") }}</p>
            </section>
        </div>

        <!-- New file / folder, rename -->
        <DkModal :model-value="!!nameDialog" :title="nameDialog ? $t(nameDialog.kind === 'rename' ? 'renameItem' : nameDialog.kind) : ''" :ok-title="$t(nameDialog?.kind === 'rename' ? 'rename' : 'create')" keep-open-on-ok :busy="busy" @update:model-value="nameDialog = $event ? nameDialog : null" @ok="submitName">
            <form v-if="nameDialog" @submit.prevent="submitName">
                <label for="vf-name" class="form-label">{{ $t(nameDialog.kind === "newFolder" ? "folderName" : "fileName") }}</label>
                <input id="vf-name" ref="nameInput" v-model="nameDialog.name" class="form-control volume-files__mono" autocomplete="off" spellcheck="false" required>
                <p class="form-text mb-0">{{ $t("createdIn", [ "/" + (nameDialog.kind === "rename" ? parentOf(nameDialog.target ?? "") : currentDir) ]) }}</p>
            </form>
        </DkModal>

        <!-- Delete -->
        <DkModal :model-value="!!deleteTarget" :title="$t(deleteTarget?.type === 'dir' ? 'deleteFolder' : 'deleteFile')" :ok-title="$t('delete')" ok-variant="danger" keep-open-on-ok :busy="busy" @update:model-value="deleteTarget = $event ? deleteTarget : null" @ok="confirmDelete">
            <p class="mb-0">{{ $t(deleteTarget?.type === "dir" ? "deleteVolumeFolderMsg" : "deleteVolumeFileMsg", [ deleteTarget?.path ]) }}</p>
        </DkModal>

        <!-- Uploads that would replace files -->
        <DkModal :model-value="!!replacing" :title="$t('replaceFiles')" :ok-title="$t('replace')" ok-variant="danger" @update:model-value="!$event && (replacing = null)" @ok="replacing && startUploads(replacing.files, true)">
            <p>{{ $t("replaceFilesMsg", [ replacing?.names.join(", ") ], replacing?.names.length ?? 0) }}</p>
        </DkModal>

        <!-- Unsaved changes -->
        <DkModal :model-value="!!pendingOpen" :title="$t('unsavedChangesTitle')" :ok-title="$t('discardChanges')" ok-variant="danger" @update:model-value="!$event && (pendingOpen = null)" @ok="pendingOpen && openFile(pendingOpen, true)">
            <p class="mb-0">{{ $t("unsavedFileMsg", [ editor?.path ]) }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * The files inside a volume: a tree (one folder loaded at a time) with
 * download, rename and delete per entry; new file, new folder and upload
 * into the chosen folder; an editor for text files. Everything runs on the
 * volume's host through a helper container (backend/volume-files.ts).
 */
import { computed, getCurrentInstance, nextTick, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import CodeMirror from "vue-codemirror6";
import { lineNumbers } from "@codemirror/view";
import { yaml } from "@codemirror/lang-yaml";
import { python } from "@codemirror/lang-python";
import DkButton from "../ui/DkButton.vue";
import DkModal from "../ui/DkModal.vue";
import { editorTheme } from "../../editorTheme";
import { formatBytes } from "../stack/stackDetails";
import { volumeFileURL } from "./volumes";
import type { VolumeFileContent, VolumeFileEntry, VolumeInfo } from "./volumes";

const props = defineProps<{
    volume: VolumeInfo;
    endpoint: string;
}>();

const emit = defineEmits<{
    /** Files changed: sizes may differ */
    (e: "changed"): void;
}>();

const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

interface Folder {
    loading: boolean;
    entries: VolumeFileEntry[] | null;
    error: string;
    truncated: boolean;
}

type Res = { ok: boolean; msg?: string };

const folders = reactive<Record<string, Folder>>({});
const open = reactive(new Set<string>());
const selected = ref<VolumeFileEntry | null>(null);

const running = computed(() => props.volume.users.filter(user => user.running));
const inUse = computed(() => running.value.length > 0);
const runningUsers = computed(() => [ ...new Set(running.value.map(user => user.project || user.container)) ].join(", "));

/**
 * The folder a path is in
 * @param path Path
 * @returns Folder, "" for the volume
 */
function parentOf(path: string): string {
    const index = path.lastIndexOf("/");
    return index === -1 ? "" : path.slice(0, index);
}

/** Where new files, folders and uploads go: the chosen folder, or the chosen file's folder */
const currentDir = computed(() => {
    if (!selected.value) {
        return "";
    }
    return selected.value.type === "dir" ? selected.value.path : parentOf(selected.value.path);
});

/**
 * Load one folder
 * @param path Folder, "" for the volume
 */
function loadFolder(path: string) {
    if (!folders[path]) {
        folders[path] = { loading: true,
            entries: null,
            error: "",
            truncated: false };
    }
    // The reactive copy: changes to the object assigned above would not show
    const folder = folders[path];
    folder.loading = true;
    root.emitAgent(props.endpoint, "volumeFiles", props.volume.name, path, (res: Res & { entries?: VolumeFileEntry[]; truncated?: boolean }) => {
        folder.loading = false;
        if (res.ok) {
            folder.entries = res.entries ?? [];
            folder.truncated = !!res.truncated;
            folder.error = "";
        } else {
            folder.error = res.msg ?? t("loadFailed");
            if (path !== "") {
                root.toastRes(res);
                open.delete(path);
            }
        }
    });
}

/** Load the volume and every open folder again */
function reloadAll() {
    loadFolder("");
    for (const path of open) {
        loadFolder(path);
    }
}

watch(() => [ props.volume.name, props.endpoint ], () => {
    for (const key of Object.keys(folders)) {
        delete folders[key];
    }
    open.clear();
    selected.value = null;
    editor.value = null;
    loadFolder("");
}, { immediate: false });

/** Rows of the tree: open folders' entries below them */
const rows = computed(() => {
    const list: { entry: VolumeFileEntry; depth: number }[] = [];
    const walk = (path: string, depth: number) => {
        for (const entry of folders[path]?.entries ?? []) {
            list.push({ entry,
                depth });
            if (entry.type === "dir" && open.has(entry.path)) {
                walk(entry.path, depth + 1);
            }
        }
    };
    walk("", 0);
    return list;
});

const truncatedAny = computed(() => Object.values(folders).some(folder => folder.truncated));

/**
 * Open or close a folder
 * @param entry Folder
 */
function toggle(entry: VolumeFileEntry) {
    if (open.has(entry.path)) {
        open.delete(entry.path);
    } else {
        open.add(entry.path);
        if (!folders[entry.path]?.entries) {
            loadFolder(entry.path);
        }
    }
}

/**
 * Click on an entry: a folder is chosen and opened, a file is opened in the editor
 * @param entry Entry
 */
function activate(entry: VolumeFileEntry) {
    selected.value = entry;
    if (entry.type === "dir") {
        toggle(entry);
    } else {
        openFile(entry.path);
    }
}

// Editor
const editor = ref<{ path: string; content: string; original: string; info: VolumeFileContent | null; loading: boolean; error: string } | null>(null);
const saving = ref(false);
const editorEl = ref<HTMLElement | null>(null);
const pendingOpen = ref<string | null>(null);
const dirty = computed(() => !!editor.value?.info && editor.value.content !== editor.value.original);
const editable = computed(() => root?.can("editor") && !!editor.value?.info && !editor.value.info.binary && !editor.value.info.tooLarge && !editor.value.error);

const extensions = computed(() => {
    const path = editor.value?.path ?? "";
    const language = /\.ya?ml$/i.test(path) ? [ yaml() ] : /\.py$/i.test(path) ? [ python() ] : [];
    return [ editorTheme, lineNumbers(), ...language ];
});

/**
 * Open a file in the editor
 * @param path File
 * @param force Drop unsaved changes of the open file
 */
function openFile(path: string, force = false) {
    if (dirty.value && !force && editor.value?.path !== path) {
        pendingOpen.value = path;
        return;
    }
    pendingOpen.value = null;
    const state = reactive({ path,
        content: "",
        original: "",
        info: null as VolumeFileContent | null,
        loading: true,
        error: "" });
    editor.value = state;
    // Below the tree on narrow screens: bring it into view
    if (window.matchMedia("(max-width: 991.98px)").matches) {
        nextTick(() => editorEl.value?.scrollIntoView({ behavior: "smooth",
            block: "start" }));
    }
    root.emitAgent(props.endpoint, "volumeFileRead", props.volume.name, path, (res: Res & { file?: VolumeFileContent }) => {
        if (editor.value !== state) {
            return;
        }
        state.loading = false;
        if (res.ok && res.file) {
            state.info = res.file;
            state.content = res.file.content;
            state.original = res.file.content;
        } else {
            state.error = res.msg ?? t("loadFailed");
        }
    });
}

/** Save the open file */
function save() {
    const state = editor.value;
    if (!state || !dirty.value || saving.value) {
        return;
    }
    saving.value = true;
    const content = state.content;
    root.emitAgent(props.endpoint, "volumeFileWrite", props.volume.name, state.path, content, false, (res: Res) => {
        saving.value = false;
        if (res.ok) {
            state.original = content;
            if (state.info) {
                state.info.sizeBytes = new Blob([ content ]).size;
            }
            root.toastSuccess(t("fileSaved", [ state.path ]));
            loadFolder(parentOf(state.path));
            emit("changed");
        } else {
            root.toastRes(res);
        }
    });
}

/** Drop the open file's changes */
function discard() {
    if (editor.value) {
        editor.value.content = editor.value.original;
    }
}

// New file, new folder, rename
const nameDialog = ref<{ kind: "newFile" | "newFolder" | "rename"; name: string; target?: string } | null>(null);
const nameInput = ref<HTMLInputElement | null>(null);
const busy = ref(false);

/**
 * Ask for a name for a new file or folder
 * @param kind newFile or newFolder
 */
function openName(kind: "newFile" | "newFolder") {
    nameDialog.value = { kind,
        name: "" };
    nextTick(() => nameInput.value?.focus());
}

/**
 * Ask for a new name
 * @param entry Entry
 */
function openRename(entry: VolumeFileEntry) {
    nameDialog.value = { kind: "rename",
        name: entry.name,
        target: entry.path };
    nextTick(() => nameInput.value?.select());
}

/** Create or rename, with the name from the dialog */
function submitName() {
    const dialog = nameDialog.value;
    if (!dialog || busy.value) {
        return;
    }
    const name = dialog.name.trim();
    if (!name || name.includes("/") || name === "." || name === "..") {
        root.toastError(t("invalidFileName"));
        return;
    }
    busy.value = true;
    const done = (res: Res, folder: string, after?: () => void) => {
        busy.value = false;
        if (!res.ok) {
            root.toastRes(res);
            return;
        }
        nameDialog.value = null;
        loadFolder(folder);
        if (folder && !open.has(folder)) {
            open.add(folder);
        }
        after?.();
        emit("changed");
    };
    if (dialog.kind === "rename" && dialog.target) {
        const from = dialog.target;
        const folder = parentOf(from);
        const to = folder ? `${folder}/${name}` : name;
        root.emitAgent(props.endpoint, "volumeRenamePath", props.volume.name, from, to, (res: Res) => done(res, folder, () => {
            // Keep the editor and the choice on the renamed entry
            const moved = (path: string) => (path === from ? to : path.startsWith(from + "/") ? to + path.slice(from.length) : path);
            if (editor.value) {
                editor.value.path = moved(editor.value.path);
            }
            if (selected.value) {
                selected.value = { ...selected.value,
                    path: moved(selected.value.path),
                    name: selected.value.path === from ? name : selected.value.name };
            }
            if (open.has(from)) {
                open.delete(from);
                open.add(to);
                loadFolder(to);
            }
        }));
        return;
    }
    const folder = currentDir.value;
    const path = folder ? `${folder}/${name}` : name;
    if (dialog.kind === "newFolder") {
        root.emitAgent(props.endpoint, "volumeMakeFolder", props.volume.name, path, (res: Res) => done(res, folder));
    } else {
        root.emitAgent(props.endpoint, "volumeFileWrite", props.volume.name, path, "", true, (res: Res) => done(res, folder, () => {
            selected.value = { name,
                path,
                type: "file",
                sizeBytes: 0,
                modifiedAt: new Date().toISOString() };
            openFile(path, true);
        }));
    }
}

// Delete
const deleteTarget = ref<VolumeFileEntry | null>(null);

/** Delete the chosen entry */
function confirmDelete() {
    const entry = deleteTarget.value;
    if (!entry || busy.value) {
        return;
    }
    busy.value = true;
    root.emitAgent(props.endpoint, "volumeDeletePath", props.volume.name, entry.path, (res: Res) => {
        busy.value = false;
        if (!res.ok) {
            root.toastRes(res);
            return;
        }
        deleteTarget.value = null;
        const gone = (path: string) => path === entry.path || path.startsWith(entry.path + "/");
        if (editor.value && gone(editor.value.path)) {
            editor.value = null;
        }
        if (selected.value && gone(selected.value.path)) {
            selected.value = null;
        }
        for (const path of [ ...open ]) {
            if (gone(path)) {
                open.delete(path);
            }
        }
        loadFolder(parentOf(entry.path));
        root.toastSuccess(t("deletedPath", [ entry.path ]));
        emit("changed");
    });
}

// Download
/**
 * Download a file, or a folder (or the whole volume, "") as .tar.gz
 * @param path Path
 */
function download(path: string) {
    root.emitAgent(props.endpoint, "volumeFileDownload", props.volume.name, path, (res: Res & { ticket?: string }) => {
        if (!res.ok || !res.ticket) {
            root.toastRes(res);
            return;
        }
        const link = document.createElement("a");
        link.href = volumeFileURL("download", res.ticket, props.endpoint);
        document.body.appendChild(link);
        link.click();
        link.remove();
    });
}

// Upload
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref<{ name: string; percent: number; index: number; total: number } | null>(null);
const replacing = ref<{ files: File[]; names: string[] } | null>(null);

/** Files chosen: ask first if some would replace files in the folder */
function pickUploads() {
    const files = [ ...(fileInput.value?.files ?? []) ];
    if (fileInput.value) {
        fileInput.value.value = "";
    }
    if (files.length === 0) {
        return;
    }
    const existing = new Set((folders[currentDir.value]?.entries ?? []).map(entry => entry.name));
    const names = files.map(file => file.name).filter(name => existing.has(name));
    if (names.length > 0) {
        replacing.value = { files,
            names };
        return;
    }
    startUploads(files, false);
}

/**
 * Upload files one after another into the current folder
 * @param files Files
 * @param overwrite Replace files of the same name
 */
async function startUploads(files: File[], overwrite: boolean) {
    replacing.value = null;
    const folder = currentDir.value;
    let done = 0;
    for (const [ index, file ] of files.entries()) {
        uploading.value = { name: file.name,
            percent: 0,
            index: index + 1,
            total: files.length };
        const error = await uploadOne(file, folder, overwrite);
        if (error) {
            root.toastError(`${file.name}: ${error}`);
        } else {
            done++;
        }
    }
    uploading.value = null;
    if (done > 0) {
        root.toastSuccess(t("uploadedFiles", [ done, "/" + folder ], done));
        loadFolder(folder);
        if (folder && !open.has(folder)) {
            open.add(folder);
        }
        emit("changed");
    }
}

/**
 * Upload one file
 * @param file File
 * @param folder Folder in the volume
 * @param overwrite Replace a file of the same name
 * @returns Error message, "" when it worked
 */
function uploadOne(file: File, folder: string, overwrite: boolean): Promise<string> {
    return new Promise((resolve) => {
        root.emitAgent(props.endpoint, "volumeFileUpload", props.volume.name, folder, overwrite, (res: Res & { ticket?: string }) => {
            if (!res.ok || !res.ticket) {
                resolve(res.msg ?? t("uploadFailed"));
                return;
            }
            // XHR, not fetch: it reports upload progress
            const xhr = new XMLHttpRequest();
            xhr.upload.onprogress = (event) => {
                if (event.lengthComputable && uploading.value) {
                    uploading.value.percent = Math.floor(event.loaded / event.total * 100);
                }
            };
            xhr.onload = () => {
                let body: { ok?: boolean; msg?: string } = {};
                try {
                    body = JSON.parse(xhr.responseText);
                } catch (e) {
                    // Not JSON: an error page
                }
                resolve(xhr.status === 200 && body.ok ? "" : body.msg ?? t("uploadFailed"));
            };
            xhr.onerror = () => resolve(t("uploadFailed"));
            xhr.open("PUT", volumeFileURL("upload", res.ticket, props.endpoint, file.name));
            xhr.setRequestHeader("Content-Type", "application/octet-stream");
            xhr.send(file);
        });
    });
}

loadFolder("");

defineExpose({ dirty });
</script>

<style scoped lang="scss">
.volume-files__warn {
    display: flex;
    gap: var(--dk-space-2);
    align-items: baseline;
    margin: 0 0 var(--dk-space-4);
    padding: var(--dk-space-2) var(--dk-space-3);
    border-radius: var(--dk-radius-sm);
    background: color-mix(in srgb, var(--dk-color-status-warning) 12%, transparent);
    color: var(--dk-color-status-warning);
    font-size: var(--dk-font-size-sm);
}

.volume-files__panes {
    display: grid;
    grid-template-columns: minmax(280px, 380px) minmax(0, 1fr);
    gap: var(--dk-space-4);
    align-items: start;

    @media (max-width: 991.98px) {
        grid-template-columns: minmax(0, 1fr);
    }
}

.volume-files__toolbar,
.volume-files__editor-head {
    flex-wrap: wrap;
    gap: var(--dk-space-2);
}

.volume-files__where,
.volume-files__file {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;

    svg {
        color: var(--dk-color-text-muted);
    }
}

.volume-files__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-1);
}

.volume-files__meta {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.volume-files__dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: var(--dk-space-1);
    border-radius: 50%;
    background: var(--dk-color-status-warning);
    vertical-align: middle;
}

.volume-files__upload {
    padding: var(--dk-space-2) var(--dk-space-4);
    border-bottom: 1px solid var(--dk-color-border);
    font-size: var(--dk-font-size-xs);
}

.volume-files__upload-text {
    display: flex;
    justify-content: space-between;
    margin-bottom: var(--dk-space-1);
    color: var(--dk-color-text-muted);
}

.volume-files__bar {
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--dk-color-hover);

    span {
        display: block;
        height: 100%;
        background: var(--dk-color-meter);
        transition: width 0.2s;
    }
}

.vf-tree {
    max-height: calc(100vh - 300px);
    min-height: 200px;
    margin: 0;
    padding: var(--dk-space-1) 0;
    overflow: auto;
    list-style: none;
}

.vf-row {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 var(--dk-space-2) 0 calc(var(--dk-space-2) + var(--depth) * 16px);
    font-size: var(--dk-font-size-sm);

    &:hover,
    &:focus-within {
        background: var(--dk-color-hover);

        .vf-row__actions {
            opacity: 1;
        }
    }
}

.vf-row--selected {
    background: var(--dk-color-selected);
    box-shadow: inset 2px 0 0 var(--dk-color-accent);

    .vf-row__actions {
        opacity: 1;
    }
}

.vf-row--open .vf-row__name {
    color: var(--dk-color-accent-text);
}

.vf-row__toggle {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 28px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--dk-color-text-muted);
    font-size: 0.7rem;
}

.vf-row__main {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: var(--dk-space-2);
    min-width: 0;
    height: 28px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--dk-color-text);
    text-align: left;

    &:focus-visible {
        outline: 2px solid var(--dk-color-accent);
        outline-offset: -2px;
    }
}

.vf-row__icon {
    flex: none;
    width: 14px;
    color: var(--dk-color-text-muted);
}

.vf-row__icon--dir {
    color: var(--dk-color-status-warning);
}

.vf-row__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.vf-row__size {
    flex: none;
    margin-left: auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.vf-row__actions {
    display: flex;
    flex: none;
    opacity: 0;
    transition: opacity var(--dk-duration-fast);

    @media (hover: none) {
        opacity: 1;
    }
}

.vf-row__action {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--dk-radius-xs);
    background: none;
    color: var(--dk-color-text-muted);
    font-size: 0.75rem;

    &:hover,
    &:focus-visible {
        background: var(--dk-color-surface-header);
        color: var(--dk-color-text-strong);
    }
}

.vf-row__action--danger:hover,
.vf-row__action--danger:focus-visible {
    color: var(--dk-color-status-exited);
}

.volume-files__note {
    margin: 0;
    padding: var(--dk-space-2) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.volume-files__editor {
    min-height: 320px;
}

// On narrow screens the editor sits below the tree: only once a file is open
@media (max-width: 991.98px) {
    .volume-files__editor--empty {
        display: none;
    }

    .vf-tree {
        min-height: 120px;
    }
}

.volume-files__placeholder {
    padding: 120px var(--dk-space-4);
}

.volume-files__nopreview p {
    margin-bottom: var(--dk-space-3);
}

.volume-files__code {
    max-height: calc(100vh - 300px);
    overflow: auto;

    :deep(.cm-editor) {
        min-height: 420px;
        font-size: var(--dk-font-size-sm);
    }
}

.volume-files__mono {
    font-family: var(--dk-font-mono);
}
</style>
