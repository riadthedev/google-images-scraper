document.addEventListener('DOMContentLoaded', function() {
    const scrapeBtn = document.getElementById('scrapeBtn');
    const status = document.getElementById('status');
    const progress = document.getElementById('progress');
    const progressFill = document.getElementById('progressFill');
    const progressText = document.getElementById('progressText');

    function showStatus(message, type = 'info') {
        status.textContent = message;
        status.className = `status ${type}`;
        status.style.display = 'block';
    }

    function updateProgress(current, total) {
        const percentage = Math.round((current / total) * 100);
        progressFill.style.width = percentage + '%';
        progressText.textContent = `${current}/${total} (${percentage}%)`;
    }

    function showProgress() {
        progress.style.display = 'block';
    }

    function hideProgress() {
        progress.style.display = 'none';
    }

    scrapeBtn.addEventListener('click', async function() {
        try {
            // Get active tab
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

            // Check if we're on a Google Maps/Business page
            if (!tab.url.includes('google.com')) {
                showStatus('Please navigate to a Google Business profile first', 'error');
                return;
            }

            scrapeBtn.disabled = true;
            scrapeBtn.textContent = 'Loading...';
            showStatus('Activating selection mode...', 'info');

            // First try to send message to content script
            let response;
            try {
                response = await chrome.tabs.sendMessage(tab.id, { action: 'scrapeImages' });
            } catch (error) {
                // Content script not injected yet, inject it now
                console.log('Injecting content script...');
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['content.js']
                });
                await chrome.scripting.insertCSS({
                    target: { tabId: tab.id },
                    files: ['content.css']
                });
                // Wait a bit for scripts to initialize
                await new Promise(resolve => setTimeout(resolve, 500));
                // Try again
                response = await chrome.tabs.sendMessage(tab.id, { action: 'scrapeImages' });
            }
            
            if (response.success) {
                if (response.imageCount) {
                    showStatus(`Found ${response.imageCount} images. Select the ones you want!`, 'success');
                    scrapeBtn.textContent = 'Exit Selection Mode';
                } else {
                    showStatus(response.message, 'info');
                    scrapeBtn.textContent = 'Enter Selection Mode';
                }
            } else {
                showStatus(response.error || 'Failed to activate selection mode', 'error');
                scrapeBtn.textContent = 'Enter Selection Mode';
            }

            scrapeBtn.disabled = false;

        } catch (error) {
            console.error('Error:', error);
            showStatus('Error: ' + error.message, 'error');
            scrapeBtn.disabled = false;
            scrapeBtn.textContent = 'Enter Selection Mode';
        }
    });
});