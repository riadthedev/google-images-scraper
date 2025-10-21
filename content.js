// JSZip should be available globally since it's loaded before this script in manifest.json
console.log('[Image Scraper] Checking for JSZip availability...');
if (typeof JSZip !== 'undefined') {
    console.log('[Image Scraper] JSZip is available!');
} else {
    console.error('[Image Scraper] JSZip is not available - check manifest.json configuration');
}

// Global state
let isSelectionMode = false;
let selectedImages = new Set();
let allImages = [];
let controlPanel = null;

console.log('[Image Scraper] Content script loaded');

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('[Image Scraper] Received message:', request);
    if (request.action === 'scrapeImages') {
        if (isSelectionMode) {
            console.log('[Image Scraper] Exiting selection mode');
            exitSelectionMode();
            sendResponse({ success: true, message: 'Selection mode disabled' });
        } else {
            console.log('[Image Scraper] Entering selection mode');
            enterSelectionMode().then(result => {
                console.log('[Image Scraper] Selection mode result:', result);
                sendResponse(result);
            }).catch(error => {
                console.error('[Image Scraper] Error:', error);
                sendResponse({ success: false, error: error.message });
            });
        }
        return true;
    }
});

async function scrollToLoadAllImages() {
    console.log('[Image Scraper] Starting to scroll to load all images...');

    // Find the scrollable container - it might be nested within HHuGCe
    let scrollContainer = document.querySelector('.HHuGCe');
    if (!scrollContainer) {
        // Try alternative selectors
        scrollContainer = document.querySelector('div[aria-label*="Photo"]') ||
                         document.querySelector('.m6QErb.DxyBCb') ||
                         document.querySelector('[role="region"]');
        if (!scrollContainer) {
            console.log('[Image Scraper] No scrollable container found');
            return;
        }
    }

    // Find the actual scrollable element (might be a child)
    const scrollableElements = scrollContainer.querySelectorAll('*');
    for (const el of scrollableElements) {
        if (el.scrollHeight > el.clientHeight) {
            scrollContainer = el;
            console.log('[Image Scraper] Found scrollable element:', el.className);
            break;
        }
    }

    let lastImageCount = 0;
    let noNewImagesCount = 0;
    let scrollAttempts = 0;
    const maxScrollAttempts = 50; // Increased attempts

    while (scrollAttempts < maxScrollAttempts) {
        // Count current images in the entire document
        const currentImages = document.querySelectorAll('.HHuGCe img, div[role="gridcell"] img').length;
        console.log(`[Image Scraper] Scroll ${scrollAttempts + 1}: Found ${currentImages} images`);

        if (currentImages === lastImageCount) {
            noNewImagesCount++;
            if (noNewImagesCount >= 3) {
                // No new images for 3 attempts, we've reached the end
                console.log('[Image Scraper] No new images after 3 attempts, finished scrolling');
                break;
            }
        } else {
            noNewImagesCount = 0; // Reset counter when new images are found
        }

        lastImageCount = currentImages;

        // Try multiple scroll methods
        scrollContainer.scrollTop = scrollContainer.scrollHeight;

        // Also try scrolling the element into view
        const lastImage = scrollContainer.querySelector('img:last-of-type');
        if (lastImage) {
            lastImage.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }

        // Wait longer for images to load
        await new Promise(resolve => setTimeout(resolve, 1500));
        scrollAttempts++;
    }

    // Scroll back to top
    scrollContainer.scrollTop = 0;

    console.log(`[Image Scraper] Scrolling complete. Total images loaded: ${lastImageCount}`);
}

async function enterSelectionMode() {
    try {
        console.log('[Image Scraper] enterSelectionMode started');

        // Check if JSZip is available
        if (typeof JSZip === 'undefined') {
            console.error('[Image Scraper] JSZip is not available');
            return { success: false, error: 'JSZip library not loaded. Please refresh the page and try again.' };
        }

        console.log('[Image Scraper] JSZip is ready');

        // Create a temporary loading message
        const loadingDiv = document.createElement('div');
        loadingDiv.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: #4285f4;
            color: white;
            padding: 20px 30px;
            border-radius: 8px;
            z-index: 10000;
            font-size: 16px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        `;
        loadingDiv.textContent = 'Loading all images, please wait...';
        document.body.appendChild(loadingDiv);

        // Scroll to load all images first
        await scrollToLoadAllImages();

        // Wait a bit for final images to render
        await new Promise(resolve => setTimeout(resolve, 500));

        // Remove loading message
        loadingDiv.remove();

        // Find images using the specific selector structure
        const images = findBusinessImagesWithSelectors();

        if (images.length === 0) {
            console.log('[Image Scraper] No images found');
            return { success: false, error: 'No images found in the photo gallery. Make sure you are on a Google Business profile with photos.' };
        }

        console.log(`[Image Scraper] Found ${images.length} images, setting up selection mode`);
        allImages = images;
        isSelectionMode = true;
        selectedImages.clear();

        // Add overlays to all images
        console.log('[Image Scraper] Adding overlays...');
        addImageOverlays();

        // Create control panel
        console.log('[Image Scraper] Creating control panel...');
        createControlPanel();

        console.log('[Image Scraper] Selection mode enabled successfully');
        return { success: true, imageCount: images.length, message: 'Selection mode enabled' };
        
    } catch (error) {
        console.error('Selection mode error:', error);
        return { success: false, error: error.message };
    }
}

function findBusinessImagesWithSelectors() {
    console.log('[Image Scraper] Starting image search...');

    // Try multiple selectors for different Google layouts
    // Be more specific to avoid social media icons
    const selectors = [
        // Check specific Google photos container
        '.G0fO6c img:not([src*="facebook"]):not([src*="static_maps"]):not([src*="/logos/"]):not([src*="data:image"])',
        'div[aria-label*="Photo"] img:not([src*="facebook"]):not([src*="static_maps"])',
        'div[role="gridcell"] img:not([src*="facebook"])',
        'g-scrolling-carousel img:not([src*="facebook"])',
        // Generic fallbacks
        'img:not([src*="facebook"]):not([src*="static_maps"]):not([src*="/logos/"]):not([src*="data:image"])',
        'img[src*="googleusercontent"]:not([src*="static_maps"])',
        'img'
    ];

    const images = [];
    let imageElements = [];

    // Try each selector until we find images
    for (const selector of selectors) {
        console.log(`[Image Scraper] Trying selector: ${selector}`);
        const elements = document.querySelectorAll(selector);
        console.log(`[Image Scraper] Found ${elements.length} elements with selector: ${selector}`);

        // Log first few image URLs to debug
        if (elements.length > 0) {
            console.log(`[Image Scraper] Sample URLs from this selector:`);
            for (let i = 0; i < Math.min(3, elements.length); i++) {
                console.log(`  - Image ${i}: ${elements[i].src}`);
                console.log(`    Alt text: ${elements[i].alt}`);
                console.log(`    Width: ${elements[i].naturalWidth}, Height: ${elements[i].naturalHeight}`);
            }
            imageElements = elements;
            break;
        }
    }

    console.log(`[Image Scraper] Total image elements found: ${imageElements.length}`);

    imageElements.forEach((img, index) => {
        // Skip Facebook logos and other non-business images
        if (img.src &&
            !img.src.includes('facebook.com/images/') &&
            !img.src.includes('/logos/') &&
            !img.src.includes('static_maps') &&
            img.naturalWidth > 50) {

            console.log(`[Image Scraper] Processing image ${index}:`);
            console.log(`  URL: ${img.src}`);
            console.log(`  Alt: ${img.alt}`);
            console.log(`  Parent class: ${img.parentElement?.className}`);

            // Modify URL to get high resolution version
            let highResUrl = img.src;
            if (img.src.includes('googleusercontent.com')) {
                // Remove existing size parameters and add =s1600 for high resolution
                highResUrl = img.src.split('=')[0] + '=s1600';
            }

            images.push({
                element: img,
                url: highResUrl,
                originalUrl: img.src,
                alt: img.alt || `business_image_${index + 1}`,
                index: index
            });
            console.log(`[Image Scraper] Added image ${index} to collection`);
        } else if (img.src) {
            console.log(`[Image Scraper] Skipped image ${index}: ${img.src.substring(0, 100)}`);
        }
    });

    console.log(`[Image Scraper] Final image count: ${images.length}`);
    return images;
}

function addImageOverlays() {
    allImages.forEach((imageData, index) => {
        const img = imageData.element;
        const container = img.closest('div[role="gridcell"]') || img.parentElement;
        
        // Make container relative and add our class
        container.style.position = 'relative';
        container.classList.add('image-scraper-container');
        
        // Create overlay
        const overlay = document.createElement('div');
        overlay.className = 'image-scraper-overlay';
        
        // Create checkbox
        const checkbox = document.createElement('div');
        checkbox.className = 'image-scraper-checkbox';
        checkbox.dataset.imageIndex = index;
        
        // Add click handler
        checkbox.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleImageSelection(index);
        });
        
        overlay.appendChild(checkbox);
        container.appendChild(overlay);
        
        // Show overlay on hover
        container.addEventListener('mouseenter', () => {
            overlay.classList.add('visible');
        });
        
        container.addEventListener('mouseleave', () => {
            if (!selectedImages.has(index)) {
                overlay.classList.remove('visible');
            }
        });
    });
}

function toggleImageSelection(index) {
    const imageData = allImages[index];
    const container = imageData.element.closest('.image-scraper-container');
    const checkbox = container.querySelector('.image-scraper-checkbox');
    const overlay = container.querySelector('.image-scraper-overlay');
    
    if (selectedImages.has(index)) {
        // Deselect
        selectedImages.delete(index);
        checkbox.classList.remove('checked');
        container.classList.remove('selected');
        overlay.classList.remove('visible');
    } else {
        // Select
        selectedImages.add(index);
        checkbox.classList.add('checked');
        container.classList.add('selected');
        overlay.classList.add('visible');
        container.classList.add('selecting');
        setTimeout(() => container.classList.remove('selecting'), 500);
    }
    
    updateControlPanel();
}

function createControlPanel() {
    // Remove existing panel if any
    if (controlPanel) {
        controlPanel.remove();
    }
    
    controlPanel = document.createElement('div');
    controlPanel.className = 'image-scraper-control-panel';
    
    const businessName = getBusinessName() || 'business_images';
    
    controlPanel.innerHTML = `
        <button class="image-scraper-close" onclick="this.closest('.image-scraper-control-panel').style.display='none'">×</button>
        <h3>📸 Image Selector</h3>
        <div class="image-scraper-stats">
            <strong><span id="selected-count">0</span></strong> of <strong><span id="total-count">${allImages.length}</span></strong> images selected
        </div>
        
        <div class="image-scraper-buttons">
            <button class="image-scraper-btn image-scraper-btn-secondary" id="select-all-btn">Select All</button>
            <button class="image-scraper-btn image-scraper-btn-secondary" id="clear-all-btn">Clear All</button>
            <button class="image-scraper-btn image-scraper-btn-secondary" id="invert-selection-btn">Invert</button>
            <button class="image-scraper-btn image-scraper-btn-secondary" id="exit-selection-btn">Exit</button>
        </div>
        
        <div class="image-scraper-download-section">
            <input type="text" class="image-scraper-filename-input" id="filename-input"
                   placeholder="Enter filename..." value="${businessName}_selected_images">
            <button class="image-scraper-btn image-scraper-btn-success" id="download-btn" disabled>
                📥 Download Selected (0)
            </button>
        </div>
        
        <div class="image-scraper-progress" id="progress-section" style="display: none;">
            <div class="image-scraper-progress-bar">
                <div class="image-scraper-progress-fill" id="progress-fill"></div>
            </div>
            <div class="image-scraper-progress-text" id="progress-text">Preparing download...</div>
        </div>
        
        <div class="image-scraper-preview" id="preview-section" style="display: none;">
            <div class="image-scraper-preview-grid" id="preview-grid"></div>
        </div>
    `;
    
    document.body.appendChild(controlPanel);
    
    // Add event listeners
    document.getElementById('select-all-btn').addEventListener('click', selectAllImages);
    document.getElementById('clear-all-btn').addEventListener('click', clearAllImages);
    document.getElementById('invert-selection-btn').addEventListener('click', invertSelection);
    document.getElementById('download-btn').addEventListener('click', downloadSelectedImages);
    document.getElementById('exit-selection-btn').addEventListener('click', exitSelectionMode);
    
    updateControlPanel();
}

function selectAllImages() {
    allImages.forEach((_, index) => {
        if (!selectedImages.has(index)) {
            selectedImages.add(index);
            const container = allImages[index].element.closest('.image-scraper-container');
            const checkbox = container.querySelector('.image-scraper-checkbox');
            const overlay = container.querySelector('.image-scraper-overlay');
            
            checkbox.classList.add('checked');
            container.classList.add('selected');
            overlay.classList.add('visible');
        }
    });
    updateControlPanel();
}

function clearAllImages() {
    selectedImages.forEach(index => {
        const container = allImages[index].element.closest('.image-scraper-container');
        const checkbox = container.querySelector('.image-scraper-checkbox');
        const overlay = container.querySelector('.image-scraper-overlay');
        
        checkbox.classList.remove('checked');
        container.classList.remove('selected');
        overlay.classList.remove('visible');
    });
    selectedImages.clear();
    updateControlPanel();
}

function invertSelection() {
    const newSelection = new Set();
    
    allImages.forEach((_, index) => {
        const container = allImages[index].element.closest('.image-scraper-container');
        const checkbox = container.querySelector('.image-scraper-checkbox');
        const overlay = container.querySelector('.image-scraper-overlay');
        
        if (selectedImages.has(index)) {
            // Deselect
            checkbox.classList.remove('checked');
            container.classList.remove('selected');
            overlay.classList.remove('visible');
        } else {
            // Select
            newSelection.add(index);
            checkbox.classList.add('checked');
            container.classList.add('selected');
            overlay.classList.add('visible');
        }
    });
    
    selectedImages = newSelection;
    updateControlPanel();
}

function updateControlPanel() {
    if (!controlPanel) return;
    
    const selectedCount = selectedImages.size;
    const downloadBtn = document.getElementById('download-btn');
    const previewSection = document.getElementById('preview-section');
    
    // Update counts
    document.getElementById('selected-count').textContent = selectedCount;
    
    // Enable/disable download button
    downloadBtn.disabled = selectedCount === 0;
    downloadBtn.textContent = `📥 Download Selected (${selectedCount})`;
    
    // Show/hide preview
    if (selectedCount > 0) {
        previewSection.style.display = 'block';
        updatePreview();
    } else {
        previewSection.style.display = 'none';
    }
}

function updatePreview() {
    const previewGrid = document.getElementById('preview-grid');
    previewGrid.innerHTML = '';
    
    selectedImages.forEach(index => {
        const imageData = allImages[index];
        const previewItem = document.createElement('div');
        previewItem.className = 'image-scraper-preview-item';
        
        previewItem.innerHTML = `
            <img src="${imageData.originalUrl}" class="image-scraper-preview-img" alt="${imageData.alt}">
            <button class="image-scraper-preview-remove" data-index="${index}">×</button>
        `;

        // Add event listener for the remove button
        const removeButton = previewItem.querySelector('.image-scraper-preview-remove');
        removeButton.addEventListener('click', () => removeFromSelection(index));
        
        previewGrid.appendChild(previewItem);
    });
}

// Global function for removing from selection (called from onclick)
window.removeFromSelection = function(index) {
    toggleImageSelection(index);
};

async function downloadSelectedImages() {
    if (selectedImages.size === 0) return;

    const progressSection = document.getElementById('progress-section');
    const progressFill = document.getElementById('progress-fill');
    const progressText = document.getElementById('progress-text');
    const downloadBtn = document.getElementById('download-btn');
    const filename = document.getElementById('filename-input').value || 'selected_images';

    // Show progress
    progressSection.style.display = 'block';
    downloadBtn.disabled = true;
    downloadBtn.textContent = 'Downloading...';

    try {
        const zip = new JSZip();
        const selectedImagesList = Array.from(selectedImages).map(index => allImages[index]);
        let completed = 0;

        // Download each selected image
        for (const imageData of selectedImagesList) {
            try {
                progressText.textContent = `Downloading image ${completed + 1} of ${selectedImagesList.length}...`;
                console.log(`[Image Scraper] Fetching image ${imageData.index} from: ${imageData.url}`);

                // Simple direct fetch of the image
                const response = await fetch(imageData.url);
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status}`);
                }

                const blob = await response.blob();
                console.log(`[Image Scraper] Downloaded image ${imageData.index}, size: ${blob.size} bytes, type: ${blob.type}`);

                // Verify blob is valid
                if (!blob || blob.size === 0) {
                    console.error(`Invalid blob for image ${imageData.index + 1}`);
                    continue;
                }

                // Determine file extension from blob type or URL
                let extension = getFileExtension(blob.type);
                if (!extension) {
                    // Try to get extension from URL
                    const urlParts = imageData.url.split('.');
                    extension = urlParts.length > 1 ? urlParts.pop().split('?')[0] : 'jpg';
                    if (extension.length > 4) extension = 'jpg'; // Default if extension is too long
                }

                const imageName = `${imageData.alt.replace(/[^a-z0-9]/gi, '_')}_${imageData.index + 1}.${extension}`;
                console.log(`Adding image to zip: ${imageName}, size: ${blob.size}, type: ${blob.type}`);

                zip.file(imageName, blob);

                completed++;
                const percentage = Math.round((completed / selectedImagesList.length) * 100);
                progressFill.style.width = percentage + '%';

            } catch (error) {
                console.error(`Failed to download image ${imageData.index + 1}:`, error);
                // Continue with next image instead of stopping
            }
        }
        
        // Generate and download zip
        progressText.textContent = 'Creating zip file...';
        const content = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(content);
        
        // Create download
        const a = document.createElement('a');
        a.href = url;
        a.download = `${filename}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        // Clean up
        URL.revokeObjectURL(url);
        
        // Success message
        progressText.textContent = `Successfully downloaded ${completed} images!`;
        setTimeout(() => {
            progressSection.style.display = 'none';
            downloadBtn.disabled = false;
            downloadBtn.textContent = `📥 Download Selected (${selectedImages.size})`;
        }, 2000);
        
    } catch (error) {
        console.error('Download error:', error);
        progressText.textContent = 'Download failed: ' + error.message;
        downloadBtn.disabled = false;
        downloadBtn.textContent = `📥 Download Selected (${selectedImages.size})`;
    }
}

function exitSelectionMode() {
    // Remove all overlays
    const containers = document.querySelectorAll('.image-scraper-container');
    containers.forEach(container => {
        const overlay = container.querySelector('.image-scraper-overlay');
        if (overlay) overlay.remove();
        container.classList.remove('image-scraper-container', 'selected');
    });
    
    // Remove control panel
    if (controlPanel) {
        controlPanel.remove();
        controlPanel = null;
    }
    
    // Reset state
    isSelectionMode = false;
    selectedImages.clear();
    allImages = [];
}

function getBusinessName() {
    // Try multiple selectors to find business name
    const nameSelectors = [
        'h1[data-attrid="title"]',
        'h1[class*="fontHeadlineLarge"]',
        'h2[data-attrid="title"]',
        'div[role="main"] h1',
        'h1'
    ];

    for (const selector of nameSelectors) {
        const element = document.querySelector(selector);
        if (element && element.textContent.trim()) {
            return element.textContent.trim().replace(/[^a-z0-9]/gi, '_').toLowerCase();
        }
    }

    return null;
}

function getFileExtension(mimeType) {
    const mimeTypes = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/gif': 'gif',
        'image/webp': 'webp',
        'image/bmp': 'bmp'
    };
    return mimeTypes[mimeType] || 'jpg';
}