import { getBlockElement } from '../blockUtils.js';
import { getSuggestEditMode, setLastCursorXPosition } from '../state.js';
import { handleStandardKeyDown } from './standardInputHandler.js';
import { handleSuggestionKeyDown } from './suggestionInputHandler.js';
import { setupGlobalShortcuts } from './globalShortcutHandler.js';
import { getCursorPosition } from '../utils.js';

let isComposing = false;

export function handleBlockKeyDown(e) {
    const isCmdOrCtrl = e.metaKey || e.ctrlKey;

    if (e.isComposing || isComposing) {
        if(e.key === 'Enter') {
             e.preventDefault();
        }
        return;
    }
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
        return;
    }

    if (isCmdOrCtrl && e.key.toLowerCase() === 'a') {
        return;
    }
    if (isCmdOrCtrl && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        return;
    }

    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
        setLastCursorXPosition(null);
    }

    const range = selection.getRangeAt(0);
    const targetElement = e.target;
    const currentBlock = getBlockElement(targetElement);

    if (!currentBlock) {
        return;
    }
    const blockId = currentBlock.dataset.blockId;
    const suggestMode = getSuggestEditMode();
    let eventHandled = false;

    if (suggestMode) {
        eventHandled = handleSuggestionKeyDown(e, currentBlock, blockId, range);
    } else {
        eventHandled = handleStandardKeyDown(e, currentBlock, blockId, range);
    }
}

function handleCompositionStart(e) {
    isComposing = true;
}

function handleCompositionEnd(e) {
    isComposing = false;
}

export function setupGlobalKeyboardListeners() {
    setupGlobalShortcuts();

    const editorArea = document.getElementById('editor-area');
    if (editorArea) {
        editorArea.addEventListener('compositionstart', handleCompositionStart);
        editorArea.addEventListener('compositionend', handleCompositionEnd);
    }
}