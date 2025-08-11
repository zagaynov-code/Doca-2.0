import { editorArea, mainContent, docList, currentDocTitleElement } from './domElements.js';
import {
    getActiveDocId,
    setActiveDocId,
    getDocumentById,
    setNextBlockId,
    addDocumentToState,
    updateDocumentInState
} from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { createBlockElement } from './blockFactory.js';
import {
    getEditableContentElement,
    getToggleTitleElement,
    getToggleChildrenWrapperElement,
    getCalloutPrimaryContentElement,
    updatePlaceholderVisibility
} from './blockUtils.js';
import { updateListAttributes } from './listManager.js';
import { updateAllQuoteConnections } from './quoteManager.js';
import { debounce, focusAtStart } from './utils.js';
import { setActiveDocumentListItem, addDocToListUI } from './sidebarController.js';
import { displayDocumentTitle } from './titleController.js';
import { clearBlockSelection, updateSelectionVisuals } from './selectionManager.js';
import { loadCommentsForDocument } from './commentController.js';
import { loadSuggestionsForDocument } from './suggestions/suggestionEvents.js';

function saveBlocksRecursive(parentElement) {
    const blocksData = [];
    const childBlocks = parentElement.querySelectorAll(':scope > .editor-block');
    childBlocks.forEach((blockEl) => {
        const blockId = parseInt(blockEl.dataset.blockId, 10);
        if (isNaN(blockId)) { return; }
        const blockType = blockEl.dataset.blockType || 'p';
        const blockData = { id: blockId, type: blockType };

        blockEl.removeAttribute('data-placeholder-type');

        blockData.indentLevel = parseInt(blockEl.dataset.indentLevel || '0', 10);
        blockData.inQuote = blockEl.hasAttribute('data-in-quote');

        if (blockType === 'callout') {
            const wrapper = blockEl.querySelector(':scope > .callout-content-wrapper');
            blockData.children = wrapper ? saveBlocksRecursive(wrapper) : [];
        } else if (blockType === 'toggle') {
            const titleElement = getToggleTitleElement(blockEl);
            const wrapper = getToggleChildrenWrapperElement(blockEl);
            blockData.titleHtml = titleElement ? titleElement.innerHTML : '';
            blockData.isOpen = blockEl.dataset.isOpen === 'true';
            blockData.children = wrapper ? saveBlocksRecursive(wrapper) : [];
        } else if (blockType === 'image') {
            blockData.src = blockEl.dataset.imageSrc || blockEl.querySelector('img')?.src || null;
        } else {
            const contentEl = getEditableContentElement(blockEl);
            blockData.html = contentEl ? contentEl.innerHTML : '';
            if (blockType === 'li') { blockData.listType = blockEl.dataset.listType || 'ul'; }
            if (blockType === 'todo') { blockData.checked = blockEl.dataset.checked === 'true'; }
        }

        Object.keys(blockData).forEach(key => {
            if (blockData[key] === null || blockData[key] === undefined || blockData[key] === false) {
                 if (key !== 'checked' && key !== 'isOpen' && key !== 'inQuote') delete blockData[key];
            }
            if (key === 'indentLevel' && blockData[key] === 0 && !['li', 'todo'].includes(blockData.type)) { delete blockData[key]; }
        });
        blocksData.push(blockData);
    });
    return blocksData;
}

export async function saveDocumentContent() {
    const currentDocId = getActiveDocId();
    if (currentDocId === null || !editorArea) return;

    try {
        const currentBlocksData = saveBlocksRecursive(editorArea);
        const newContent = { blocks: currentBlocksData };
        
        updateDocumentInState(currentDocId, { content: newContent });
        await supabaseClient.updateDocument(currentDocId, { content: newContent });

    } catch (error) {
        console.error(`Error saving content for doc ${currentDocId}:`, error);
    }
}
export const debouncedSave = debounce(saveDocumentContent, 500);

function loadBlocksRecursive(blocksData, parentElement) {
    if (!Array.isArray(blocksData)) { return; }

    blocksData.forEach((blockData) => {
        if (!blockData || typeof blockData !== 'object') { return; }
        if (blockData.id !== undefined && typeof blockData.id === 'number' && !isNaN(blockData.id)) { setNextBlockId(blockData.id + 1); }
        
        const blockElement = createBlockElement(blockData);

        if (blockElement) {
            parentElement.appendChild(blockElement);
            updatePlaceholderVisibility(blockElement);
            if ((blockData.type === 'callout' || blockData.type === 'toggle') && Array.isArray(blockData.children) && blockData.children.length > 0) {
                let wrapper;
                if (blockData.type === 'callout') { wrapper = blockElement.querySelector(':scope > .callout-content-wrapper'); }
                else { wrapper = getToggleChildrenWrapperElement(blockElement); }
                if (wrapper) {
                    loadBlocksRecursive(blockData.children, wrapper);
                }
            }
        }
    });
}

function loadDocumentContent(docId) {
    clearBlockSelection({ updateVisuals: false });
    const doc = getDocumentById(docId);

    if (!editorArea) { return; }
    editorArea.innerHTML = '';

    if (doc && doc.content && doc.content.blocks && Array.isArray(doc.content.blocks) && doc.content.blocks.length > 0) {
         loadBlocksRecursive(doc.content.blocks, editorArea);
    } else {
        const firstBlockData = { type: 'p', html: '' };
        const firstBlockElement = createBlockElement(firstBlockData);
        if (firstBlockElement) {
            editorArea.appendChild(firstBlockElement);
            updatePlaceholderVisibility(firstBlockElement);
        }
    }

    if (document.activeElement && editorArea.contains(document.activeElement)) {
        document.activeElement.blur();
    }
    editorArea.blur();

    updateSelectionVisuals();
    updateListAttributes();
    updateAllQuoteConnections();
    if (mainContent) mainContent.scrollTop = 0;
}

export async function loadDocument(docId) {
    const currentDocId = getActiveDocId();
    if (currentDocId !== null && currentDocId !== docId) {
        await saveDocumentContent();
    }
    setActiveDocId(docId);

    if (docId === null) {
        displayDocumentTitle(null);
        setActiveDocumentListItem(null);
        if (editorArea) { editorArea.innerHTML = '<p class="editor-placeholder">Выберите или создайте документ.</p>'; }
        clearBlockSelection();
        loadCommentsForDocument(null);
        loadSuggestionsForDocument(null);
        return;
    }

    const docToLoad = getDocumentById(docId);
    if (!docToLoad) {
        loadDocument(null);
        return;
    }

    displayDocumentTitle(docId);
    setActiveDocumentListItem(docId);
    loadDocumentContent(docId);
    loadCommentsForDocument(docId);
    loadSuggestionsForDocument(docId);
}

export async function createNewDocument() {
    await saveDocumentContent();
    
    const defaultTitle = `Без названия`;
    const newDocData = {
        title: defaultTitle,
        content: { blocks: [] },
        icon: null,
        status: 'active',
        comments: [],
        suggestions: []
    };

    const newDoc = await supabaseClient.addDocument(newDocData);

    if (newDoc) {
        if (!newDoc.title.includes(newDoc.id)) {
            const finalTitle = `${newDoc.title} ${newDoc.id}`;
            await supabaseClient.updateDocument(newDoc.id, { title: finalTitle });
            newDoc.title = finalTitle;
        }
        
        addDocumentToState(newDoc);
        addDocToListUI(newDoc);
        await loadDocument(newDoc.id);

        if(currentDocTitleElement) {
             currentDocTitleElement.focus();
             const range = document.createRange();
             range.selectNodeContents(currentDocTitleElement);
             const sel = window.getSelection();
             sel?.removeAllRanges();
             sel?.addRange(range);
        }
    } else {
        alert("Не удалось создать новый документ.");
    }
}