// My Text Editor 2.3/js/eventHandlers/keyboardUtils.js

export function isEffectivelyOnlySpaces(htmlString) {
    if (typeof htmlString !== 'string' || htmlString.length === 0) {
        return false;
    }
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlString;
    const textContent = tempDiv.textContent;
    return textContent.length > 0 && textContent.trim() === '';
}

export function calculateLength(node) {
    if (!node) return 0;
    if (node.nodeType === Node.TEXT_NODE) return node.length;
    if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') return 1;
        let len = 0;
        node.childNodes.forEach(child => len += calculateLength(child));
        return len;
    }
    return 0;
}

export function rangesAreEqual(range1, range2) {
    if (!range1 || !range2) return range1 === range2;
    return (
        range1.startContainer === range2.startContainer &&
        range1.startOffset === range2.startOffset &&
        range1.endContainer === range2.endContainer &&
        range1.endOffset === range2.endOffset &&
        range1.collapsed === range2.collapsed
    );
}