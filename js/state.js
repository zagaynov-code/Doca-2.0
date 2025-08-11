import { INITIAL_CONTENT } from './config.js';

export const CURRENT_USER_ID = 'user123';
export const CURRENT_USER_NAME = 'Данил Загайнов';

let activeDocId = null;
let documents = []; 
let nextBlockId = 1;

let selectedBlockIds = new Set();
let selectionAnchorId = null;
let selectionFocusId = null;
let selectAllState = 0;
let lastCursorXPosition = null;
let lastUsedColor = { type: 'text', value: 'var(--primary-text-color)' };

let isSuggestingEditsModeActive = false;
let activeListSuggestionId = null;
let activeComposingSuggestionId = null;

let lastFormattingSuggestion = {
    suggestionId: null,
    blockId: null,
    range: null,
    timestamp: 0,
    formats: []
};

export function setDocuments(docs) {
    documents = docs;
    let maxBlockId = 0;
    documents.forEach(doc => {
        if (doc.content && doc.content.blocks) {
            const findMaxId = (blocks) => {
                blocks.forEach(block => {
                    if (block.id > maxBlockId) maxBlockId = block.id;
                    if (block.children) findMaxId(block.children);
                });
            };
            findMaxId(doc.content.blocks);
        }
    });
    nextBlockId = maxBlockId + 1;
}

export function getActiveDocId() {
    return activeDocId;
}

export function setActiveDocId(docId) {
    activeDocId = docId;
}

export function getAllDocuments() {
    return documents.filter(doc => doc.status === 'active');
}

export function getDeletedDocuments() {
    return documents.filter(doc => doc.status === 'deleted');
}

export function getDocumentById(docId) {
    if (docId === null || docId === undefined) return null;
    return documents.find(doc => doc.id === parseInt(docId, 10));
}

export function addDocumentToState(newDoc) {
    documents.push(newDoc);
}

export function updateDocumentInState(docId, updates) {
    const docIndex = documents.findIndex(doc => doc.id === parseInt(docId, 10));
    if (docIndex !== -1) {
        documents[docIndex] = { ...documents[docIndex], ...updates };
        return true;
    }
    return false;
}

export function removeDocumentFromState(docId) {
    const docIdInt = parseInt(docId, 10);
    documents = documents.filter(doc => doc.id !== docIdInt);
}

export function getNextBlockIdAndIncrement() {
    const currentId = nextBlockId;
    nextBlockId++;
    return currentId;
}

export function setNextBlockId(val) {
    nextBlockId = Math.max(nextBlockId, val);
}

export function getSelectedBlockIds() { return selectedBlockIds; }
export function addSelectedBlockId(id) { selectedBlockIds.add(String(id)); }
export function removeSelectedBlockId(id) { selectedBlockIds.delete(String(id)); }
export function clearSelectedBlockIds() { selectedBlockIds.clear(); }
export function hasSelectedBlockId(id) { return selectedBlockIds.has(String(id)); }

export function getSelectionAnchorId() { return selectionAnchorId; }
export function setSelectionAnchorId(id) { selectionAnchorId = id === null ? null : String(id); }
export function getSelectionFocusId() { return selectionFocusId; }
export function setSelectionFocusId(id) { selectionFocusId = id === null ? null : String(id); }

export function getSelectAllState() { return selectAllState; }
export function setSelectAllState(state) { selectAllState = state; }

export function getLastCursorXPosition() { return lastCursorXPosition; }
export function setLastCursorXPosition(xPos) { lastCursorXPosition = xPos; }

export function getLastUsedColor() { return lastUsedColor; }
export function setLastUsedColor(value, type) {
    if (value && type && value !== 'inherit' && value !== 'transparent') {
        lastUsedColor = { type, value };
    }
}

export function getSuggestEditMode() { return isSuggestingEditsModeActive; }
export function setSuggestEditMode(isActive) { 
    isSuggestingEditsModeActive = isActive;
    if (!isActive) {
        clearLastFormattingSuggestion();
        setActiveComposingSuggestionId(null);
    }
}

export function getActiveComposingSuggestionId() {
    return activeComposingSuggestionId;
}

export function setActiveComposingSuggestionId(id) {
    activeComposingSuggestionId = id;
    if (id === null) {
        setActiveListSuggestionId(null);
    }
}

export function getActiveListSuggestionId() {
    return activeListSuggestionId;
}

export function setActiveListSuggestionId(id) {
    activeListSuggestionId = id;
}

export function getLastFormattingSuggestion() { return lastFormattingSuggestion; }

export function setLastFormattingSuggestion(suggestionId, blockId, range, format) {
    if (suggestionId === null) {
        lastFormattingSuggestion = { suggestionId: null, blockId: null, range: null, timestamp: 0, formats: [] };
    } else {
        lastFormattingSuggestion = {
            suggestionId: suggestionId,
            blockId: blockId,
            range: range,
            timestamp: Date.now(),
            formats: [format]
        };
    }
}

export function updateLastFormattingSuggestion(newFormat) {
    if (lastFormattingSuggestion.suggestionId) {
        lastFormattingSuggestion.timestamp = Date.now();
        if (!lastFormattingSuggestion.formats.includes(newFormat)) {
            lastFormattingSuggestion.formats.push(newFormat);
        }
    }
}
export function clearLastFormattingSuggestion() {
    lastFormattingSuggestion = { suggestionId: null, blockId: null, range: null, timestamp: 0, formats: [] };
}

export function getSuggestionsForDoc(docId) {
    const doc = getDocumentById(docId);
    return doc ? doc.suggestions || [] : [];
}

export function getSuggestionById(suggestionId) {
    for (const doc of documents) {
        if (doc.suggestions) {
            const suggestion = doc.suggestions.find(s => s.id === suggestionId);
            if (suggestion) return { ...suggestion, docId: doc.id };
        }
    }
    return null;
}

export function getCommentById(commentId) {
    for (const doc of documents) {
        if (doc.comments) {
            const comment = doc.comments.find(c => c.id === commentId);
            if (comment) return { ...comment, docId: doc.id };
        }
    }
    return null;
}

export function getReplyById(parentCommentId, replyId) {
    const parentComment = getCommentById(parentCommentId);
    if (parentComment && parentComment.replies) {
        return parentComment.replies.find(reply => reply.id === replyId) || null;
    }
    return null;
}

export function getSuggestionReplyById(parentSuggestionId, replyId) {
    const parentSuggestion = getSuggestionById(parentSuggestionId);
    if (parentSuggestion && parentSuggestion.replies) {
        return parentSuggestion.replies.find(reply => reply.id === replyId) || null;
    }
    return null;
}

export function getCommentsForDoc(docId) {
    const doc = getDocumentById(docId);
    return doc ? doc.comments || [] : [];
}