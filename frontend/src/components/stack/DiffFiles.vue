<template>
    <div class="editor-diff">
        <section v-for="item in rows" v-show="item.rows.length > 0" :key="item.name" class="editor-diff__file dk-panel" :aria-label="item.name">
            <header class="dk-panel__head">
                <h3 class="dk-panel__title editor-diff__name">{{ item.name }}</h3>
                <span class="editor-diff__stat">
                    <span class="editor-diff__plus">+{{ item.added }}</span>
                    <span class="editor-diff__minus">−{{ item.removed }}</span>
                </span>
            </header>
            <table class="editor-diff__table">
                <tbody>
                    <tr v-for="(row, index) in item.rows" :key="index" :class="`editor-diff__row--${row.type}`">
                        <template v-if="row.type === 'skip'">
                            <td colspan="4" class="editor-diff__skip">{{ $t("unchangedLines", [ row.count ], row.count) }}</td>
                        </template>
                        <template v-else>
                            <td class="editor-diff__num">{{ row.oldLine ?? "" }}</td>
                            <td class="editor-diff__num">{{ row.newLine ?? "" }}</td>
                            <td class="editor-diff__sign" aria-hidden="true">{{ row.type === "add" ? "+" : row.type === "remove" ? "−" : "" }}</td>
                            <td class="editor-diff__text">
                                <span v-if="row.type !== 'same'" class="visually-hidden">{{ row.type === "add" ? $t("added") : $t("removed") }}:</span>{{ row.text }}
                            </td>
                        </template>
                    </tr>
                </tbody>
            </table>
        </section>
    </div>
</template>

<script setup lang="ts">
/**
 * Line diffs of several files, one panel each; a file without changes is hidden.
 *
 *   <DiffFiles :files="[ { name: 'compose.yaml', before, after } ]" />
 */
import { computed } from "vue";
import { diffLines, withContext } from "./diff";

const props = defineProps<{
    files: { name: string; before: string; after: string }[];
}>();

const rows = computed(() => props.files.map((file) => {
    const diff = diffLines(file.before, file.after);
    return {
        name: file.name,
        rows: withContext(diff),
        added: diff.filter(line => line.type === "add").length,
        removed: diff.filter(line => line.type === "remove").length,
    };
}));
</script>

<style scoped lang="scss">
.editor-diff__file {
    overflow: hidden;

    & + & {
        margin-top: var(--dk-space-4);
    }
}

.editor-diff__name {
    font-family: var(--dk-font-mono);
}

.editor-diff__stat {
    display: flex;
    gap: var(--dk-space-2);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
}

.editor-diff__plus {
    color: var(--dk-color-status-active);
}

.editor-diff__minus {
    color: var(--dk-color-status-exited);
}

.editor-diff__table {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);

    td {
        padding: 0 var(--dk-space-2);
        vertical-align: top;
    }
}

.editor-diff__num {
    width: 1%;
    color: var(--dk-color-text-faint);
    text-align: right;
    user-select: none;
    white-space: nowrap;
}

.editor-diff__sign {
    width: 1%;
    user-select: none;
}

.editor-diff__text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

.editor-diff__row--add {
    background-color: color-mix(in srgb, var(--dk-color-status-active) 12%, transparent);

    .editor-diff__sign {
        color: var(--dk-color-status-active);
    }
}

.editor-diff__row--remove {
    background-color: color-mix(in srgb, var(--dk-color-status-exited) 12%, transparent);

    .editor-diff__sign {
        color: var(--dk-color-status-exited);
    }
}

.editor-diff__skip {
    padding: var(--dk-space-1) var(--dk-space-3) !important;
    background-color: var(--dk-color-surface-sunken);
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-sans);
    font-size: var(--dk-font-size-xs);
}
</style>
