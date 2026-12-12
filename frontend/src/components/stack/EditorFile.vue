<template>
    <section class="editor-file" :aria-label="$t('editorFiles')">
        <div class="editor-file__tabs" role="tablist" :aria-label="$t('editorFiles')">
            <button
                v-for="item in files"
                :id="`editor-file-tab-${item.value}`"
                :key="item.value"
                type="button"
                role="tab"
                class="editor-file__tab"
                :class="{ active: file === item.value }"
                :aria-selected="file === item.value"
                :aria-controls="`editor-file-${item.value}`"
                @click="emit('update:file', item.value)"
            >
                <font-awesome-icon :icon="item.icon" aria-hidden="true" />
                {{ item.label }}
                <span v-if="item.changed" class="editor-file__dot" :title="$t('fileChanged')"><span class="visually-hidden">{{ $t("fileChanged") }}</span></span>
            </button>
        </div>

        <div v-show="file === 'compose'" :id="'editor-file-compose'" class="editor-file__body" role="tabpanel" aria-labelledby="editor-file-tab-compose">
            <code-mirror
                v-model="ctx.stack.composeYAML"
                :extensions="extensions"
                minimal
                wrap="true"
                :dark="$root.isDark"
                tab="true"
                :hasFocus="ctx.editorFocus"
                @change="ctx.yamlCodeChange"
            />
        </div>
        <div v-show="file === 'env'" :id="'editor-file-env'" class="editor-file__body" role="tabpanel" aria-labelledby="editor-file-tab-env">
            <code-mirror
                v-model="ctx.stack.composeENV"
                :extensions="extensionsEnv"
                minimal
                wrap="true"
                :dark="$root.isDark"
                tab="true"
                :hasFocus="ctx.editorFocus"
                @change="ctx.yamlCodeChange"
            />
        </div>

        <div v-if="file === 'compose' && errors.length > 0" class="editor-file__error" role="alert">
            <font-awesome-icon icon="circle-exclamation" aria-hidden="true" />
            <span>
                <strong v-if="errors[0].line">{{ $t("lineN", [ errors[0].line ]) }}:</strong>
                {{ errors[0].message }}
            </span>
        </div>

        <ComposeHints v-if="file === 'compose'" />

        <footer class="editor-file__status">
            <span>{{ file === "compose" ? composeName : ".env" }}</span>
            <span v-if="file === 'compose'" :class="errors.length > 0 ? 'editor-file__bad' : 'editor-file__ok'">
                <font-awesome-icon :icon="errors.length > 0 ? 'circle-exclamation' : 'check'" aria-hidden="true" />
                {{ errors.length > 0 ? $t("errorCount", [ errors.length ], errors.length) : $t("noErrors") }}
            </span>
            <button
                v-if="file === 'compose' && hints && hints.hints.value.length > 0"
                id="compose-hints-chip"
                type="button"
                class="editor-file__hints"
                :class="{ 'editor-file__hints--none': hints.shown.value.length === 0 }"
                :aria-expanded="hints.open.value ? 'true' : 'false'"
                aria-controls="compose-hints-list"
                :title="$t('composeHintsChipTitle')"
                @click="hints.open.value && hints.tab.value === 'open' ? hints.setOpen(false) : hints.showTab('open')"
            >
                <font-awesome-icon icon="circle-info" aria-hidden="true" />
                {{ $t("composeHintsCount", [ hints.shown.value.length ], hints.shown.value.length) }}
            </button>
            <span class="ms-auto">{{ $t("lnCol", [ cursor[file].line, cursor[file].col ]) }}</span>
        </footer>
    </section>
</template>

<script setup lang="ts">
/**
 * The files of the stack being edited: compose.yaml and .env, one shown at a
 * time, with YAML errors underlined in place and listed below, and the
 * cursor position. Editor focus goes to the stack context: while an editor
 * has focus the YAML is the source of truth, otherwise the form is.
 */
import { computed, reactive } from "vue";
import CodeMirror from "vue-codemirror6";
import { yaml } from "@codemirror/lang-yaml";
import { python } from "@codemirror/lang-python";
import { lineNumbers, EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import { linter, lintGutter } from "@codemirror/lint";
import type { Diagnostic } from "@codemirror/lint";
import { parseDocument } from "yaml";
import { editorTheme } from "../../editorTheme";
import ComposeHints from "./ComposeHints.vue";
import { useHintState } from "./composeHintsState";
import { useStackContext } from "./context";

type FileName = "compose" | "env";

defineProps<{
    file: FileName;
}>();

const emit = defineEmits<{
    (e: "update:file", value: FileName): void;
}>();

const ctx = useStackContext();
const hints = useHintState();

const composeName = computed(() => ctx.stack.composeFileName || "compose.yaml");

const files = computed(() => [
    {
        value: "compose" as const,
        label: composeName.value,
        icon: "file",
        changed: ctx.stack.composeYAML !== ctx.original.yaml,
    },
    {
        value: "env" as const,
        label: ".env",
        icon: "file-lines",
        changed: (ctx.stack.composeENV ?? "") !== ctx.original.env,
    },
]);

interface FileError {
    message: string;
    line?: number;
    from: number;
    to: number;
}

/**
 * Errors in a compose file: YAML syntax, and a `services` that is not a map
 * @param text compose.yaml
 * @returns Errors, with their position
 */
function findErrors(text: string): FileError[] {
    const doc = parseDocument(text);
    const errors: FileError[] = doc.errors.map(error => ({
        // The parser's message repeats the source; keep the first line
        message: error.message.split("\n")[0],
        line: error.linePos?.[0].line,
        from: error.pos[0],
        to: Math.max(error.pos[1], error.pos[0] + 1),
    }));
    if (errors.length === 0) {
        const services = doc.toJS()?.services;
        if (services !== undefined && services !== null && (Array.isArray(services) || typeof services !== "object")) {
            const node = doc.get("services", true) as { range?: number[] } | undefined;
            const from = node?.range?.[0] ?? 0;
            errors.push({
                message: "Services must be an object",
                line: text.slice(0, from).split("\n").length,
                from,
                to: node?.range?.[1] ?? from + 1,
            });
        }
    }
    return errors;
}

const errors = computed(() => findErrors(ctx.stack.composeYAML ?? ""));

const yamlLinter = linter((view) => findErrors(view.state.doc.toString()).map((error): Diagnostic => ({
    from: Math.min(error.from, view.state.doc.length),
    to: Math.min(error.to, view.state.doc.length),
    severity: "error",
    message: error.message,
})), { delay: 300 });

// Cursor position per file, 1-based
const cursor = reactive({
    compose: {
        line: 1,
        col: 1,
    },
    env: {
        line: 1,
        col: 1,
    },
});

const trackCursor = (name: FileName) => EditorView.updateListener.of((update) => {
    if (update.selectionSet || update.docChanged) {
        const head = update.state.selection.main.head;
        const line = update.state.doc.lineAt(head);
        cursor[name].line = line.number;
        cursor[name].col = head - line.from + 1;
    }
});

const focusEffectHandler = (state: EditorState, focusing: boolean) => {
    ctx.editorFocus = focusing;
    return null;
};

const extensions = [
    editorTheme,
    yaml(),
    lineNumbers(),
    lintGutter(),
    yamlLinter,
    trackCursor("compose"),
    EditorView.focusChangeEffect.of(focusEffectHandler),
];

const extensionsEnv = [
    editorTheme,
    python(),
    lineNumbers(),
    trackCursor("env"),
    EditorView.focusChangeEffect.of(focusEffectHandler),
];
</script>

<style scoped lang="scss">
.editor-file {
    display: flex;
    flex-direction: column;
    min-width: 0;
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-md);
    background-color: var(--dk-color-surface);
    overflow: hidden;
}

.editor-file__tabs {
    display: flex;
    gap: var(--dk-space-1);
    padding: var(--dk-space-1) var(--dk-space-2) 0;
    border-bottom: 1px solid var(--dk-color-border);
    background-color: var(--dk-color-surface-sunken);
}

.editor-file__tab {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
    margin-bottom: -1px;
    padding: var(--dk-space-2) var(--dk-space-3);
    border: 1px solid transparent;
    border-radius: var(--dk-radius-sm) var(--dk-radius-sm) 0 0;
    background: transparent;
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);

    svg {
        font-size: 0.85em;
    }

    &:hover {
        color: var(--dk-color-text-strong);
    }

    &.active {
        border-color: var(--dk-color-border);
        border-bottom-color: var(--dk-color-surface);
        background-color: var(--dk-color-surface);
        color: var(--dk-color-text-strong);
    }
}

.editor-file__dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background-color: var(--dk-color-status-warning);
}

// Scrolls inside once the file is taller than the window, instead of growing the page
.editor-file__body {
    flex: 1;
    min-height: 420px;
    max-height: max(420px, calc(100vh - 330px));
    overflow: auto;

    :deep(.cm-editor) {
        min-height: 420px;
        font-size: var(--dk-font-size-sm);
    }
}

.editor-file__error {
    display: flex;
    align-items: baseline;
    gap: var(--dk-space-2);
    padding: var(--dk-space-2) var(--dk-space-3);
    border-top: 1px solid color-mix(in srgb, var(--dk-color-status-exited) 40%, transparent);
    background-color: color-mix(in srgb, var(--dk-color-status-exited) 10%, transparent);
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-sm);

    svg {
        color: var(--dk-color-status-exited);
    }
}

.editor-file__status {
    display: flex;
    align-items: center;
    gap: var(--dk-space-4);
    padding: var(--dk-space-1) var(--dk-space-3);
    border-top: 1px solid var(--dk-color-border);
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
}

.editor-file__hints {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-1);
    padding: 0 var(--dk-space-1);
    border: 0;
    border-radius: var(--dk-radius-xs);
    background: none;
    color: var(--dk-color-status-warning);
    font: inherit;

    &:hover {
        background: var(--dk-color-surface-sunken);
    }
}

.editor-file__hints--none {
    color: var(--dk-color-text-muted);
}

.editor-file__ok svg {
    color: var(--dk-color-status-active);
}

.editor-file__bad {
    color: var(--dk-color-status-exited);
}
</style>
