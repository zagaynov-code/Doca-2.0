export const editorArea = document.getElementById('editor-area');
export const mainContent = document.querySelector('.main-content');

export const leftSidebar = document.querySelector('.left-sidebar');
export const addNewDocButton = document.getElementById('add-new-doc-btn');
export const docList = document.getElementById('document-list');
export const currentDocTitleElement = document.getElementById('current-doc-title');

if (!editorArea) console.error("DOM Element not found: #editor-area");
if (!mainContent) console.error("DOM Element not found: .main-content");
if (!leftSidebar) console.error("DOM Element not found: .left-sidebar");
if (!addNewDocButton) console.error("DOM Element not found: #add-new-doc-btn");
if (!docList) console.error("DOM Element not found: #document-list");
if (!currentDocTitleElement) console.error("DOM Element not found: #current-doc-title");

export let selectionRectangleElement = null;

export function setSelectionRectangleElement(element) {
    selectionRectangleElement = element;
}

export function getSelectionRectangleElement() {
    return selectionRectangleElement;
}