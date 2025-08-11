import { saveDocumentContent, debouncedSave } from '../documentManager.js';
import { getSelectedBlockIds, setSelectAllState } from '../state.js';
import { clearBlockSelection } from '../selectionManager.js';
import { updatePlaceholderVisibility, isBlockContentEmpty, getEditableContentElement } from '../blockUtils.js';
import { editorArea } from '../domElements.js';

export function handleCheckboxClick(e) {
    e.stopPropagation();

    const blockElement = e.target.closest('.editor-block[data-block-type="todo"]');

    if (!blockElement) {
        return;
    }

    const currentState = blockElement.dataset.checked === 'true';
    const newStateString = String(!currentState);
    blockElement.setAttribute('data-checked', newStateString);

    saveDocumentContent();
}

export function handleToggleIndicatorClick(e) {
     const indicator = e.target;
     const toggleBlock = indicator.closest('.editor-block[data-block-type="toggle"]');

     if (toggleBlock) {
         e.stopPropagation();
         const currentState = toggleBlock.dataset.isOpen === 'true';
         toggleBlock.setAttribute('data-is-open', String(!currentState));
         debouncedSave();
     }
}

export function handleBlockFocus(e) {
    const focusedElement = e.target;
    const currentBlock = focusedElement.closest('.editor-block');

    setSelectAllState(0);

    if (!currentBlock) {
        return;
    }
    
    const allBlocks = editorArea.querySelectorAll('.is-focused');
    allBlocks.forEach(block => {
        if (block !== currentBlock) {
            block.classList.remove('is-focused');
            updatePlaceholderVisibility(block);
        }
    });
    currentBlock.classList.add('is-focused');

    updatePlaceholderVisibility(currentBlock);

    const currentBlockId = currentBlock.dataset.blockId;
    const selectedIds = getSelectedBlockIds();

    if (selectedIds.size > 0 && !selectedIds.has(currentBlockId)) {
        let isInsideSelectedContainer = false;
        const parentWrapper = currentBlock.parentElement;
        if (parentWrapper?.matches('.callout-content-wrapper, .toggle-children-wrapper')) {
            const parentBlock = parentWrapper.closest('.editor-block');
            if (parentBlock && selectedIds.has(parentBlock.dataset.blockId)) {
                isInsideSelectedContainer = true;
            }
        }

        if (!isInsideSelectedContainer) {
            clearBlockSelection();
        }
    }
}