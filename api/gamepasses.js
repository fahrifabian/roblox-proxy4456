// api/gamepasses.js - ADVANCED VERSION WITH ALL APIS
const axios = require('axios');

// Helper function to fetch with error handling
async function fetchWithRetry(url, retries = 2) {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await axios.get(url, {
                timeout: 5000,
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': 'Roblox/GamepassProxy'
                }
            });
            return response.data;
        } catch (error) {
            if (i === retries - 1) throw error;
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    }
}

module.exports = async (req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate');
    
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    
    const { userId } = req.query;
    
    if (!userId) {
        return res.json({ 
            success: false, 
            error: 'No userId provided' 
        });
    }
    
    console.log(`[API] Fetching all assets for user ${userId}`);
    
    const allGamepasses = [];
    const seenIds = new Set();
    
    try {
        // 1. FETCH USER'S CREATED GAMES
        console.log('[1] Fetching user games...');
        const gamesUrl = `https://games.roblox.com/v2/users/${userId}/games?limit=50&sortOrder=Asc`;
        const gamesData = await fetchWithRetry(gamesUrl);
        
        if (gamesData && gamesData.data) {
            console.log(`Found ${gamesData.data.length} games`);
            
            // 2. FETCH GAMEPASSES FROM EACH GAME
            for (const game of gamesData.data) {
                try {
                    const passesUrl = `https://games.roblox.com/v1/games/${game.rootPlaceId}/game-passes?limit=100&sortOrder=Asc`;
                    const passesData = await fetchWithRetry(passesUrl);
                    
                    if (passesData && passesData.data) {
                        for (const pass of passesData.data) {
                            if (!seenIds.has(pass.id)) {
                                seenIds.add(pass.id);
                                allGamepasses.push({
                                    id: pass.id,
                                    name: pass.name || `Support ${pass.price || 0} R$`,
                                    displayName: pass.displayName || pass.name,
                                    price: pass.price || 0,
                                    description: pass.description || '',
                                    sellerId: pass.sellerId || userId,
                                    sellerName: pass.sellerName || 'Player',
                                    isForSale: pass.isForSale !== false,
                                    productId: pass.productId,
                                    iconImageId: pass.iconImageId,
                                    gameId: game.id,
                                    gameName: game.name,
                                    type: 'gamepass'
                                });
                            }
                        }
                    }
                } catch (err) {
                    console.error(`Error fetching passes for game ${game.id}:`, err.message);
                }
            }
        }
        
        // 3. FETCH USER'S INVENTORY GAMEPASSES (Alternative method)
        console.log('[2] Fetching inventory gamepasses...');
        try {
            // Try multiple endpoints for better coverage
            const inventoryUrls = [
                `https://inventory.roblox.com/v1/users/${userId}/assets/collectibles?limit=100&sortOrder=Asc&assetType=GamePass`,
                `https://www.roblox.com/users/inventory/list-json?assetTypeId=34&userId=${userId}&itemsPerPage=100`
            ];
            
            for (const invUrl of inventoryUrls) {
                try {
                    const invData = await fetchWithRetry(invUrl);
                    
                    if (invData) {
                        const items = invData.data || invData.Data || invData.Items || [];
                        for (const item of items) {
                            const passId = item.id || item.Id || item.assetId || item.AssetId;
                            if (passId && !seenIds.has(passId)) {
                                seenIds.add(passId);
                                allGamepasses.push({
                                    id: passId,
                                    name: item.name || item.Name || `Gamepass ${passId}`,
                                    price: item.price || item.Price || 0,
                                    description: item.description || item.Description || '',
                                    sellerId: userId,
                                    type: 'inventory_gamepass'
                                });
                            }
                        }
                    }
                } catch (err) {
                    console.log(`Inventory endpoint failed: ${err.message}`);
                }
            }
        } catch (err) {
            console.log('Inventory fetch failed:', err.message);
        }
        
        // 4. FETCH CATALOG ITEMS (Shirts, T-Shirts, etc.)
        console.log('[3] Fetching catalog items...');
        try {
            const catalogUrl = `https://catalog.roblox.com/v1/search/items/details?Category=3&CreatorTargetId=${userId}&CreatorType=User&Limit=100`;
            const catalogData = await fetchWithRetry(catalogUrl);
            
            if (catalogData && catalogData.data) {
                for (const item of catalogData.data) {
                    if (item.itemType === 'Asset' && item.price !== undefined) {
                        if (!seenIds.has(item.id)) {
                            seenIds.add(item.id);
                            allGamepasses.push({
                                id: item.id,
                                name: item.name || 'Catalog Item',
                                price: item.price || 0,
                                description: item.description || '',
                                sellerId: userId,
                                assetType: item.assetType,
                                type: 'catalog_item'
                            });
                        }
                    }
                }
            }
        } catch (err) {
            console.log('Catalog fetch failed:', err.message);
        }
        
        // 5. If still no items found, check if user exists and return defaults
        if (allGamepasses.length === 0) {
            console.log('[!] No gamepasses found, creating defaults');
            
            // Check if user exists
            try {
                const userUrl = `https://users.roblox.com/v1/users/${userId}`;
                const userData = await fetchWithRetry(userUrl);
                
                if (userData) {
                    // User exists, create default donation options
                    const defaultAmounts = [5, 10, 25, 50, 100, 250, 500, 1000];
                    for (const amount of defaultAmounts) {
                        allGamepasses.push({
                            id: 0,
                            name: `Donate ${amount} R$`,
                            price: amount,
                            description: `Support ${userData.name || 'this player'} with ${amount} Robux`,
                            sellerId: userId,
                            sellerName: userData.name || 'Player',
                            isDefault: true,
                            type: 'default'
                        });
                    }
                }
            } catch (err) {
                console.log('User check failed:', err.message);
            }
        }
        
        // Sort by price
        allGamepasses.sort((a, b) => a.price - b.price);
        
        // Limit to reasonable amount
        const finalGamepasses = allGamepasses.slice(0, 100);
        
        console.log(`[✓] Returning ${finalGamepasses.length} items`);
        
        return res.json({ 
            success: true, 
            gamepasses: finalGamepasses,
            totalFound: finalGamepasses.length,
            userId: userId
        });
        
    } catch (error) {
        console.error('[ERROR] Main error:', error.message);
        
        // Return defaults on error
        const defaultAmounts = [5, 10, 25, 50, 100];
        const defaultGamepasses = defaultAmounts.map(amount => ({
            id: 0,
            name: `Donate ${amount} R$`,
            price: amount,
            description: `Support with ${amount} Robux`,
            sellerId: userId,
            isDefault: true,
            type: 'default'
        }));
        
        return res.json({ 
            success: true, 
            gamepasses: defaultGamepasses,
            error: error.message,
            note: 'Using defaults due to API error'
        });
    }
};