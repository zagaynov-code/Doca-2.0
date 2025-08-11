import { editorArea } from '../domElements.js';
import { createRangeFromOffsets } from '../utils.js';

const SUGGESTION_DELETED_CLASS = 'suggestion-deleted';
const SUGGESTION_ADDED_CLASS = 'suggestion-added';
const SUGGESTED_NEW_BLOCK_FORMAT_CLASS = 'suggested-new-block-format';

export function unwrapSuggestionSpan(spanElement) {
    const parent = spanElement.parentNode;
    if (!parent) return;
    while (spanElement.firstChild) {
        parent.insertBefore(spanElement.firstChild, spanElement);
    }
    parent.removeChild(spanElement);
    if (parent.normalize) parent.normalize();
}

export function restoreSuggestionHighlighting(suggestionData) {
    const { id, blockId, originalText, suggestedText, startOffset, endOffset, metadata } = suggestionData;

    if (!blockId) {
        return;
    }

    const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    if (!blockElement) {
        return;
    }

    const existingSuggestionSpan = blockElement.querySelector(
        `.suggestion-added[data-suggestion-id="${id}"], .suggestion-deleted[data-suggestion-id="${id}"]`
    );
    if (existingSuggestionSpan) {
        return;
    }

    if (metadata?.isBlockFormatPlaceholder) {
        if (blockElement.matches('[data-block-type="li"], [data-block-type="todo"]')) {
            blockElement.classList.add(SUGGESTED_NEW_BLOCK_FORMAT_CLASS);
        }
        return;
    }

    if (startOffset === undefined || endOffset === undefined) {
        return;
    }

    const range = createRangeFromOffsets(blockElement, startOffset, endOffset);
    if (!range) {
        return;
    }

    if (originalText) {
        try {
            range.deleteContents();
        } catch (e) {
            console.error(`Error deleting contents for suggestion ${id}`, e);
            return;
        }
    }

    if (suggestedText) {
        const addSpan = document.createElement('span');
        addSpan.className = SUGGESTION_ADDED_CLASS;
        addSpan.dataset.suggestionId = id;
        addSpan.innerHTML = suggestedText;
        try {
            range.insertNode(addSpan);
            range.setStartAfter(addSpan);
            range.collapse(true);
        } catch (e) {
            console.error(`Could not insert added text span for suggestion ${id}:`, e);
        }
    }

    if (originalText) {
        const delSpan = document.createElement('span');
        delSpan.className = SUGGESTION_DELETED_CLASS;
        delSpan.dataset.suggestionId = id;
        delSpan.innerHTML = originalText;
        try {
            range.insertNode(delSpan);
        } catch (e) {
            console.error(`Could not insert deleted text span for suggestion ${id}:`, e);
        }
    }
}