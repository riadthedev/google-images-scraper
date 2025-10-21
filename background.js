// Background script for handling extension events
console.log('[Background] Script loaded');

chrome.runtime.onInstalled.addListener(() => {
    console.log('[Background] Google Business Profile Image Scraper installed');
});

// Handle messages from content script and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('[Background] Received message:', message, 'from:', sender.tab ? `tab ${sender.tab.id}` : 'popup');

    if (message.type === 'progress') {
        // Forward progress messages to popup if it's open
        chrome.runtime.sendMessage(message).catch(() => {
            // Popup might be closed, ignore error
        });
    }

    // Keep message channel open
    return true;
});

// Log any errors
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // Keep the message channel open by returning true
    return true;
});