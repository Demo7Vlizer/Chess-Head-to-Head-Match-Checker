// Chess Head-to-Head Match Checker
// Uses Chess.com API to fetch and analyze games

const API_BASE = 'https://api.chess.com/pub/player';

// Cache for player games to avoid duplicate API calls
const gamesCache = new Map();

// Initialize date input to today
document.addEventListener('DOMContentLoaded', () => {
    const dateInput = document.getElementById('date');
    const bulkDateInput = document.getElementById('bulkDate');
    const today = new Date().toISOString().split('T')[0];
    dateInput.value = today;
    dateInput.max = today;
    bulkDateInput.value = today;
    bulkDateInput.max = today;

    // Tab switching
    document.querySelectorAll('.tab-button').forEach(button => {
        button.addEventListener('click', () => {
            const tabName = button.dataset.tab;
            switchTab(tabName);
        });
    });

    // Update player counts in bulk mode
    document.getElementById('side1Players').addEventListener('input', updatePlayerCounts);
    document.getElementById('side2Players').addEventListener('input', updatePlayerCounts);

    // Theme toggle
    initializeTheme();
});

// Theme management
function initializeTheme() {
    const themeToggle = document.getElementById('themeToggle');
    const savedTheme = localStorage.getItem('theme') || 'light';
    
    // Set initial theme
    if (savedTheme === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
        themeToggle.checked = true;
    } else {
        document.documentElement.setAttribute('data-theme', 'light');
        themeToggle.checked = false;
    }
    
    // Add event listener for theme toggle
    themeToggle.addEventListener('change', (e) => {
        if (e.target.checked) {
            document.documentElement.setAttribute('data-theme', 'dark');
            localStorage.setItem('theme', 'dark');
        } else {
            document.documentElement.setAttribute('data-theme', 'light');
            localStorage.setItem('theme', 'light');
        }
    });
}

// Switch between tabs
function switchTab(tabName) {
    document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    document.getElementById(`${tabName}MatchTab`).classList.add('active');
    
    // Clear previous results
    document.getElementById('results').classList.add('hidden');
    document.getElementById('error').classList.add('hidden');
}

// Update player count display
function updatePlayerCounts() {
    const side1Text = document.getElementById('side1Players').value;
    const side2Text = document.getElementById('side2Players').value;
    const side1Players = parsePlayerList(side1Text);
    const side2Players = parsePlayerList(side2Text);
    
    document.getElementById('side1Count').textContent = `${side1Players.length} players`;
    document.getElementById('side2Count').textContent = `${side2Players.length} players`;
}

// Parse player list from text (handles newlines, commas, tabs)
// Keep ALL entries including duplicates for side-by-side pairing
function parsePlayerList(text) {
    if (!text || !text.trim()) return [];
    
    // Parse and keep ALL entries (including duplicates) to preserve row-by-row pairing
    const players = text
        .split(/[\n,\t]+/)
        .map(name => name.trim())
        .filter(name => name.length > 0);
    
    return players; // Return all players as-is, no deduplication
}

// Handle single match form submission
document.getElementById('matchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const username1 = document.getElementById('username1').value.trim();
    const username2 = document.getElementById('username2').value.trim();
    const date = document.getElementById('date').value;
    
    // Hide previous results
    document.getElementById('results').classList.add('hidden');
    document.getElementById('error').classList.add('hidden');
    
    // Show loading
    document.getElementById('loading').classList.remove('hidden');
    document.getElementById('loadingText').textContent = 'Searching for matches...';
    document.getElementById('progressBar').classList.add('hidden');
    document.getElementById('checkButton').disabled = true;
    
    try {
        const result = await checkMatch(username1, username2, date);
        displayResults(result, username1, username2);
    } catch (error) {
        displayError(error.message);
    } finally {
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('checkButton').disabled = false;
    }
});

// Handle bulk match form submission
document.getElementById('bulkMatchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const side1Text = document.getElementById('side1Players').value;
    const side2Text = document.getElementById('side2Players').value;
    const date = document.getElementById('bulkDate').value;
    
    const side1Players = parsePlayerList(side1Text);
    const side2Players = parsePlayerList(side2Text);
    
    if (side1Players.length === 0 || side2Players.length === 0) {
        displayError('Please provide at least one player in each side.');
        return;
    }
    
    // Warn for very large datasets
    const totalPlayers = new Set([...side1Players, ...side2Players]).size;
    const totalPairs = Math.min(side1Players.length, side2Players.length);
    
    if (totalPlayers > 500 || totalPairs > 500) {
        const proceed = confirm(
            `You're about to process ${totalPlayers} unique players and ${totalPairs} pairs.\n\n` +
            `This may take ${Math.ceil(totalPlayers / 10) * 0.2} minutes or more.\n\n` +
            `The system will:\n` +
            `- Fetch game data for ${totalPlayers} players\n` +
            `- Check ${totalPairs} player pairs\n` +
            `- Handle rate limiting automatically\n\n` +
            `Do you want to continue?`
        );
        
        if (!proceed) {
            return;
        }
    }
    
    // Hide previous results
    document.getElementById('results').classList.add('hidden');
    document.getElementById('error').classList.add('hidden');
    
    // Show loading with progress
    document.getElementById('loading').classList.remove('hidden');
    document.getElementById('progressBar').classList.remove('hidden');
    document.getElementById('bulkCheckButton').disabled = true;
    
    // Clear cache for new date
    gamesCache.clear();
    
    try {
        const results = await checkBulkMatches(side1Players, side2Players, date);
        displayBulkResults(results, side1Players, side2Players, date);
    } catch (error) {
        displayError(error.message);
    } finally {
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('bulkCheckButton').disabled = false;
    }
});

// Main function to check for matches
async function checkMatch(username1, username2, date) {
    const dateObj = new Date(date);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    
    // Fetch games for both players in parallel
    const [games1, games2] = await Promise.all([
        fetchPlayerGames(username1, year, month),
        fetchPlayerGames(username2, year, month)
    ]);
    
    // Find matches where they played each other
    const matches = findMatches(games1, games2, username1, username2, date);
    
    return {
        found: matches.length > 0,
        matches: matches
    };
}

// Fetch games for a player in a specific month (with caching and retry logic)
async function fetchPlayerGames(username, year, month, useCache = true, retries = 3) {
    const cacheKey = `${username}_${year}_${month}`;
    
    if (useCache && gamesCache.has(cacheKey)) {
        return gamesCache.get(cacheKey);
    }
    
    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            const url = `${API_BASE}/${username}/games/${year}/${month}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                if (response.status === 404) {
                    const emptyResult = [];
                    if (useCache) gamesCache.set(cacheKey, emptyResult);
                    return emptyResult;
                }
                
                // Handle rate limiting
                if (response.status === 429) {
                    if (attempt < retries - 1) {
                        const waitTime = Math.pow(2, attempt) * 1000; // Exponential backoff
                        await new Promise(resolve => setTimeout(resolve, waitTime));
                        continue;
                    }
                    throw new Error(`Rate limit exceeded for ${username}`);
                }
                
                throw new Error(`Failed to fetch games: ${response.statusText}`);
            }
            
            const data = await response.json();
            const games = data.games || [];
            
            if (useCache) {
                gamesCache.set(cacheKey, games);
            }
            
            return games;
        } catch (error) {
            if (attempt === retries - 1) {
                // Last attempt failed
                if (error.message.includes('not found') && !useCache) {
                    throw error;
                }
                // For bulk operations, return empty array on final failure
                const emptyResult = [];
                if (useCache) gamesCache.set(cacheKey, emptyResult);
                return emptyResult;
            }
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
        }
    }
    
    // Fallback
    const emptyResult = [];
    if (useCache) gamesCache.set(cacheKey, emptyResult);
    return emptyResult;
}

// Find matches between two players on a specific date
function findMatches(games1, games2, username1, username2, date) {
    const matches = [];
    const seenGameUrls = new Set(); // Track seen game URLs to avoid duplicates
    const targetDate = date; // YYYY-MM-DD format
    
    // Check games from player 1
    for (const game of games1) {
        const gameDate = extractDate(game.end_time);
        if (gameDate === targetDate) {
            const opponent = game.white.username === username1 ? game.black.username : game.white.username;
            if (opponent.toLowerCase() === username2.toLowerCase()) {
                // Use URL as primary identifier, fallback to white/black/date combination
                const gameId = game.url || `${game.white.username}|${game.black.username}|${gameDate}`;
                if (!seenGameUrls.has(gameId)) {
                    seenGameUrls.add(gameId);
                    matches.push({
                        ...game,
                        player1: username1,
                        player2: username2
                    });
                }
            }
        }
    }
    
    // Also check games from player 2 (in case one player's data is incomplete)
    for (const game of games2) {
        const gameDate = extractDate(game.end_time);
        if (gameDate === targetDate) {
            const opponent = game.white.username === username2 ? game.black.username : game.white.username;
            if (opponent.toLowerCase() === username1.toLowerCase()) {
                // Use URL as primary identifier, fallback to white/black/date combination
                const gameId = game.url || `${game.white.username}|${game.black.username}|${gameDate}`;
                if (!seenGameUrls.has(gameId)) {
                    seenGameUrls.add(gameId);
                    matches.push({
                        ...game,
                        player1: username1,
                        player2: username2
                    });
                }
            }
        }
    }
    
    return matches;
}

// Extract date from timestamp (YYYY-MM-DD format)
function extractDate(timestamp) {
    if (!timestamp) return null;
    const date = new Date(timestamp * 1000);
    return date.toISOString().split('T')[0];
}

// Calculate points based on game result
function calculatePoints(game, username) {
    const isWhite = game.white.username.toLowerCase() === username.toLowerCase();
    let result;
    
    if (isWhite) {
        result = game.white.result;
    } else {
        result = game.black.result;
    }
    
    // Chess.com result format from player's perspective:
    // Win: "win"
    // Loss: "checkmated", "resigned", "timeout", "lose", "abandoned"
    // Draw: "agreed", "repetition", "stalemate", "insufficient", "50move"
    if (result === 'win') {
        return { points: 1, result: 'Win' };
    } else if (result === 'agreed' || result === 'repetition' || result === 'stalemate' || result === 'insufficient' || result === '50move') {
        return { points: 0.5, result: 'Draw' };
    } else {
        // Loss: checkmated, resigned, timeout, lose, abandoned
        return { points: 0, result: 'Loss' };
    }
}

// Display results
function displayResults(result, username1, username2) {
    const resultsDiv = document.getElementById('results');
    resultsDiv.innerHTML = '';
    
    if (!result.found || result.matches.length === 0) {
        resultsDiv.className = 'results no-match';
        resultsDiv.innerHTML = `
            <h2>No Match Found</h2>
            <p>No match was found between <strong>${username1}</strong> and <strong>${username2}</strong> on the specified date.</p>
        `;
    } else {
        resultsDiv.className = 'results match-found';
        
        // Calculate aggregate points across all matches
        let player1TotalPoints = 0;
        let player2TotalPoints = 0;
        const matchDetails = [];
        
        for (const match of result.matches) {
            const player1Result = calculatePoints(match, username1);
            const player2Result = calculatePoints(match, username2);
            player1TotalPoints += player1Result.points;
            player2TotalPoints += player2Result.points;
            matchDetails.push({ match, player1Result, player2Result });
        }
        
        // Determine overall winner
        let winner = null;
        if (player1TotalPoints > player2TotalPoints) {
            winner = username1;
        } else if (player2TotalPoints > player1TotalPoints) {
            winner = username2;
        }
        
        const firstMatch = result.matches[0];
        const matchCountText = result.matches.length > 1 
            ? `<p><em>${result.matches.length} matches found. Showing aggregate scores.</em></p>` 
            : '';
        
        resultsDiv.innerHTML = `
            <h2>Match Found! 🎉</h2>
            <div class="match-info">
                <p><strong>Date:</strong> ${document.getElementById('date').value}</p>
                <p><strong>White:</strong> ${firstMatch.white.username}</p>
                <p><strong>Black:</strong> ${firstMatch.black.username}</p>
                ${matchCountText}
            </div>
            <div class="result-section">
                <div class="player-result ${winner === username1 ? 'winner' : winner === username2 ? 'loser' : 'draw'}">
                    <h3>${username1}</h3>
                    <div class="points">${player1TotalPoints.toFixed(1)}</div>
                    <div class="result-text">${result.matches.length > 1 ? 'Total Points' : matchDetails[0].player1Result.result}</div>
                </div>
                <div class="player-result ${winner === username2 ? 'winner' : winner === username1 ? 'loser' : 'draw'}">
                    <h3>${username2}</h3>
                    <div class="points">${player2TotalPoints.toFixed(1)}</div>
                    <div class="result-text">${result.matches.length > 1 ? 'Total Points' : matchDetails[0].player2Result.result}</div>
                </div>
            </div>
        `;
    }
    
    resultsDiv.classList.remove('hidden');
}

// Bulk match checking - Side by side pairing (row by row)
async function checkBulkMatches(side1Players, side2Players, date) {
    const dateObj = new Date(date);
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    
    // Get all unique players for fetching games
    const allPlayers = [...new Set([...side1Players, ...side2Players])];
    
    // Determine how many pairs to check (minimum of both sides)
    const totalChecks = Math.min(side1Players.length, side2Players.length);
    let completedChecks = 0;
    
    // Warn for very large datasets
    if (allPlayers.length > 500) {
        updateLoadingText(`Processing ${allPlayers.length} players. This may take several minutes...`);
    }
    
    // Fetch games for all unique players first (parallel with batching and rate limiting)
    const batchSize = 10;
    const delayBetweenBatches = 200; // 200ms delay between batches to avoid rate limiting
    
    for (let i = 0; i < allPlayers.length; i += batchSize) {
        const batch = allPlayers.slice(i, i + batchSize);
        
        try {
            await Promise.all(batch.map(player => fetchPlayerGames(player, year, month, true)));
        } catch (error) {
            // If rate limited, wait longer and retry
            if (error.message && error.message.includes('rate limit') || error.message.includes('429')) {
                updateLoadingText(`Rate limit reached. Waiting 5 seconds before continuing...`);
                await new Promise(resolve => setTimeout(resolve, 5000));
                // Retry the batch
                await Promise.all(batch.map(player => fetchPlayerGames(player, year, month, true)));
            } else {
                // For other errors, continue with next batch
                console.warn(`Error fetching batch starting at ${i}:`, error);
            }
        }
        
        // Update progress
        const fetchProgress = ((i + batch.length) / allPlayers.length) * 50;
        updateProgress(fetchProgress);
        updateLoadingText(`Fetching games: ${Math.min(i + batch.length, allPlayers.length)}/${allPlayers.length} players`);
        
        // Add delay between batches to avoid rate limiting (except for last batch)
        if (i + batchSize < allPlayers.length) {
            await new Promise(resolve => setTimeout(resolve, delayBetweenBatches));
        }
    }
    
    // Now check side-by-side pairs (row by row)
    const matches = [];
    
    for (let i = 0; i < totalChecks; i++) {
        const player1 = side1Players[i];
        const player2 = side2Players[i];
        
        // Skip if same player (can't play against themselves)
        if (player1.toLowerCase() === player2.toLowerCase()) {
            matches.push({
                player1,
                player2,
                matches: []
            });
            completedChecks++;
            continue;
        }
        
        const games1 = gamesCache.get(`${player1}_${year}_${month}`) || [];
        const games2 = gamesCache.get(`${player2}_${year}_${month}`) || [];
        
        const foundMatches = findMatches(games1, games2, player1, player2, date);
        
        // Always add the pair, even if no matches found
        matches.push({
            player1,
            player2,
            matches: foundMatches
        });
        
        completedChecks++;
        const progress = 50 + (completedChecks / totalChecks) * 50;
        updateProgress(progress);
        updateLoadingText(`Checking: ${player1} vs ${player2} (${completedChecks}/${totalChecks})`);
    }
    
    return matches;
}

// Update progress bar
function updateProgress(percentage) {
    document.getElementById('progressFill').style.width = `${Math.min(percentage, 100)}%`;
}

// Update loading text
function updateLoadingText(text) {
    document.getElementById('loadingText').textContent = text;
}

// Pagination functions
function setupPagination(tableRows, results, matchesFound, noMatchesFound) {
    const prevBtn = document.getElementById('prevPage');
    const nextBtn = document.getElementById('nextPage');
    const prevBtnBottom = document.getElementById('prevPageBottom');
    const nextBtnBottom = document.getElementById('nextPageBottom');
    
    const updatePagination = (page) => {
        const hideNoMatches = document.getElementById('hideNoMatches')?.checked || false;
        renderPage(page, tableRows, results, hideNoMatches);
        
        // Update buttons
        const isFirstPage = page === 1;
        const isLastPage = page === window.totalPages;
        
        [prevBtn, prevBtnBottom].forEach(btn => {
            if (btn) btn.disabled = isFirstPage;
        });
        [nextBtn, nextBtnBottom].forEach(btn => {
            if (btn) btn.disabled = isLastPage;
        });
        
        // Update page numbers
        document.querySelectorAll('#currentPage, #currentPageBottom').forEach(el => {
            if (el) el.textContent = page;
        });
        
        // Update showing range
        const from = (page - 1) * window.itemsPerPage + 1;
        const to = Math.min(page * window.itemsPerPage, results.length);
        const showingFrom = document.getElementById('showingFrom');
        const showingTo = document.getElementById('showingTo');
        if (showingFrom) showingFrom.textContent = from;
        if (showingTo) showingTo.textContent = to;
    };
    
    const goToPage = (page) => {
        if (page >= 1 && page <= window.totalPages) {
            window.currentPage = page;
            updatePagination(page);
            // Scroll to top of table
            document.querySelector('.table-wrapper')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };
    
    if (prevBtn) prevBtn.addEventListener('click', () => goToPage(window.currentPage - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goToPage(window.currentPage + 1));
    if (prevBtnBottom) prevBtnBottom.addEventListener('click', () => goToPage(window.currentPage - 1));
    if (nextBtnBottom) nextBtnBottom.addEventListener('click', () => goToPage(window.currentPage + 1));
    
    // Initial render
    updatePagination(1);
}

function renderPage(page, tableRows, results, hideNoMatches) {
    const start = (page - 1) * window.itemsPerPage;
    const end = start + window.itemsPerPage;
    const tbody = document.getElementById('resultsTableBody');
    
    if (!tbody) return;
    
    let rowsToShow = tableRows.slice(start, end);
    
    if (hideNoMatches) {
        // Filter out "No Match" rows for current page
        const filteredRows = [];
        let visibleIndex = 0;
        for (let i = start; i < Math.min(end, results.length); i++) {
            if (results[i].matches.length > 0) {
                filteredRows.push(tableRows[i]);
                visibleIndex++;
            }
        }
        rowsToShow = filteredRows;
    }
    
    tbody.innerHTML = rowsToShow.join('');
}

function updateSummaryText(hideNoMatches, total, matchesFound, noMatchesFound, visibleCount) {
    const summaryText = document.querySelector('.results .summary-stats')?.previousElementSibling;
    if (summaryText && summaryText.tagName === 'DIV') {
        const p = summaryText.querySelector('p');
        if (p) {
            if (hideNoMatches) {
                p.innerHTML = `
                    The system pairs players <strong>side-by-side</strong> (row 1 with row 1, row 2 with row 2, etc.).<br>
                    Showing: <strong>${visibleCount}</strong> pairs with matches (${noMatchesFound} "No Match" entries hidden)
                `;
            } else {
                p.innerHTML = `
                    The system pairs players <strong>side-by-side</strong> (row 1 with row 1, row 2 with row 2, etc.).<br>
                    Total pairs checked: <strong>${total}</strong> | 
                    Matches found: <strong>${matchesFound}</strong> | 
                    No matches: <strong>${noMatchesFound}</strong>
                `;
            }
        }
    }
}

// Display bulk results
function displayBulkResults(results, side1Players, side2Players, date) {
    const resultsDiv = document.getElementById('results');
    resultsDiv.innerHTML = '';
    
    if (results.length === 0) {
        resultsDiv.className = 'results no-match';
        resultsDiv.innerHTML = `
            <h2>No Matches Found</h2>
            <p>No matches were found between the provided players on ${date}.</p>
            <p><strong>Total combinations checked:</strong> ${side1Players.length * side2Players.length}</p>
        `;
    } else {
        resultsDiv.className = 'results match-found';
        
        // Calculate statistics
        let totalMatches = 0;
        let totalPointsSide1 = 0;
        let totalPointsSide2 = 0;
        
        const tableRows = [];
        
        for (const result of results) {
            const { player1, player2, matches } = result;
            totalMatches += matches.length;
            
            // Calculate points for this match
            let player1Points = 0;
            let player2Points = 0;
            
            if (matches.length > 0) {
                for (const match of matches) {
                    const p1Result = calculatePoints(match, player1);
                    const p2Result = calculatePoints(match, player2);
                    player1Points += p1Result.points;
                    player2Points += p2Result.points;
                }
                
                totalPointsSide1 += player1Points;
                totalPointsSide2 += player2Points;
            }
            
            // Determine result badge
            let resultBadge = '';
            if (matches.length === 0) {
                resultBadge = '<span class="result-badge no-match">No Match</span>';
            } else if (player1Points > player2Points) {
                resultBadge = '<span class="result-badge win">Win</span>';
            } else if (player2Points > player1Points) {
                resultBadge = '<span class="result-badge loss">Loss</span>';
            } else {
                resultBadge = '<span class="result-badge draw">Draw</span>';
            }
            
            tableRows.push(`
                <tr>
                    <td>${player1}</td>
                    <td>${player2}</td>
                    <td>${matches.length === 0 ? '-' : matches.length}</td>
                    <td>${matches.length === 0 ? '-' : player1Points.toFixed(1)}</td>
                    <td>${matches.length === 0 ? '-' : player2Points.toFixed(1)}</td>
                    <td>${resultBadge}</td>
                </tr>
            `);
        }
        
        // Count matches vs no matches
        const matchesFound = results.filter(r => r.matches.length > 0).length;
        const noMatchesFound = results.filter(r => r.matches.length === 0).length;
        
        // Pagination settings for large datasets
        const itemsPerPage = 100;
        const totalPages = Math.ceil(results.length / itemsPerPage);
        const showPagination = results.length > itemsPerPage;
        
        resultsDiv.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 15px;">
                <h2 style="margin: 0;">Bulk Match Results 🎉</h2>
                <div style="display: flex; gap: 10px; align-items: center;">
                    <label style="display: flex; align-items: center; gap: 5px; font-size: 0.9em; color: var(--text-secondary); cursor: pointer;">
                        <input type="checkbox" id="hideNoMatches" style="cursor: pointer;">
                        Hide "No Match" entries
                    </label>
                    <button id="downloadBtn" class="download-btn">
                        📥 Download Excel
                    </button>
                </div>
            </div>
            <div style="margin-bottom: 15px; padding: 12px; background: #f8f9fa; border-radius: 8px; border-left: 4px solid #667eea;">
                <p style="margin: 0 0 8px 0; color: #333; font-size: 0.9em; font-weight: 600;">
                    Results Summary:
                </p>
                <p style="margin: 0; color: #666; font-size: 0.85em;">
                    The system pairs players <strong>side-by-side</strong> (row 1 with row 1, row 2 with row 2, etc.).<br>
                    Total pairs checked: <strong>${results.length}</strong> | 
                    Matches found: <strong>${matchesFound}</strong> | 
                    No matches: <strong>${noMatchesFound}</strong>
                </p>
            </div>
            <div class="summary-stats">
                <div class="stat-card">
                    <div class="stat-value">${results.length}</div>
                    <div class="stat-label">Player Pairs</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${totalMatches}</div>
                    <div class="stat-label">Total Matches</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${totalPointsSide1.toFixed(1)}</div>
                    <div class="stat-label">Side 1 Total Points</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${totalPointsSide2.toFixed(1)}</div>
                    <div class="stat-label">Side 2 Total Points</div>
                </div>
            </div>
            <div class="table-wrapper">
                ${showPagination ? `
                    <div style="margin-bottom: 15px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                        <div style="color: var(--text-secondary); font-size: 0.9em;">
                            Showing <strong id="showingFrom">1</strong> - <strong id="showingTo">${Math.min(itemsPerPage, results.length)}</strong> of <strong>${results.length}</strong> results
                        </div>
                        <div style="display: flex; gap: 5px;">
                            <button id="prevPage" class="page-btn" disabled>← Previous</button>
                            <span style="padding: 8px 12px; color: var(--text-primary);">Page <span id="currentPage">1</span> of ${totalPages}</span>
                            <button id="nextPage" class="page-btn">Next →</button>
                        </div>
                    </div>
                ` : ''}
                <table class="results-table">
                    <thead>
                        <tr>
                            <th>Side 1 Player</th>
                            <th>Side 2 Player</th>
                            <th>Matches</th>
                            <th>Side 1 Points</th>
                            <th>Side 2 Points</th>
                            <th>Result</th>
                        </tr>
                    </thead>
                    <tbody id="resultsTableBody">
                        ${showPagination ? tableRows.slice(0, itemsPerPage).join('') : tableRows.join('')}
                    </tbody>
                </table>
                ${showPagination ? `
                    <div style="margin-top: 15px; display: flex; justify-content: center; gap: 5px;">
                        <button id="prevPageBottom" class="page-btn" disabled>← Previous</button>
                        <span style="padding: 8px 12px; color: var(--text-primary);">Page <span id="currentPageBottom">1</span> of ${totalPages}</span>
                        <button id="nextPageBottom" class="page-btn">Next →</button>
                    </div>
                ` : ''}
            </div>
            <p style="margin-top: 15px; color: #666; font-size: 0.9em;">
                <strong>Date:</strong> ${date} | 
                <strong>Total pairs checked:</strong> ${Math.min(side1Players.length, side2Players.length)} (side-by-side pairing)
            </p>
        `;
        
        // Store results data for download function
        window.currentResultsData = {
            results: results,
            date: date,
            side1Players: side1Players,
            side2Players: side2Players,
            totalMatches: totalMatches,
            totalPointsSide1: totalPointsSide1,
            totalPointsSide2: totalPointsSide2
        };
        
        // Store all table rows and results for pagination and filtering
        window.allTableRows = tableRows;
        window.allResults = results;
        window.currentPage = 1;
        window.itemsPerPage = itemsPerPage;
        window.totalPages = totalPages;
        
        // Add event listener to download button
        const downloadBtn = document.getElementById('downloadBtn');
        if (downloadBtn) {
            downloadBtn.addEventListener('click', () => {
                downloadExcel(results, date);
            });
        }
        
        // Add pagination event listeners
        if (showPagination) {
            setupPagination(tableRows, results, matchesFound, noMatchesFound);
        }
        
        // Add event listener to hide "No Match" checkbox
        const hideNoMatchesCheckbox = document.getElementById('hideNoMatches');
        if (hideNoMatchesCheckbox) {
            hideNoMatchesCheckbox.addEventListener('change', (e) => {
                if (showPagination) {
                    // Re-render current page with filter
                    renderPage(window.currentPage, tableRows, results, e.target.checked);
                } else {
                    const tbody = document.querySelector('.results-table tbody');
                    if (tbody) {
                        const rows = Array.from(tbody.querySelectorAll('tr'));
                        let visibleCount = 0;
                        
                        rows.forEach((row, index) => {
                            const result = results[index];
                            if (e.target.checked && result && result.matches.length === 0) {
                                row.style.display = 'none';
                            } else {
                                row.style.display = '';
                                visibleCount++;
                            }
                        });
                        
                        updateSummaryText(e.target.checked, results.length, matchesFound, noMatchesFound, visibleCount);
                    }
                }
            });
        }
    }
    
    resultsDiv.classList.remove('hidden');
}

// Display error message
function displayError(message) {
    const errorDiv = document.getElementById('error');
    errorDiv.textContent = message;
    errorDiv.classList.remove('hidden');
}

// Download results as Excel (CSV format)
function downloadExcel(results, date) {
    if (!results || results.length === 0) {
        alert('No data to download');
        return;
    }
    
    const data = window.currentResultsData || {};
    
    // Prepare CSV content
    const csvRows = [];
    
    // Add header row
    csvRows.push('Side 1 Player,Side 2 Player,Matches,Side 1 Points,Side 2 Points,Result');
    
    // Escape commas and quotes in CSV
    const escapeCSV = (str) => {
        if (str === null || str === undefined) return '';
        const strValue = String(str);
        if (strValue.includes(',') || strValue.includes('"') || strValue.includes('\n')) {
            return `"${strValue.replace(/"/g, '""')}"`;
        }
        return strValue;
    };
    
    // Add data rows
    for (const result of results) {
        const { player1, player2, matches } = result;
        
        // Calculate points
        let player1Points = 0;
        let player2Points = 0;
        
        if (matches.length > 0) {
            for (const match of matches) {
                const p1Result = calculatePoints(match, player1);
                const p2Result = calculatePoints(match, player2);
                player1Points += p1Result.points;
                player2Points += p2Result.points;
            }
        }
        
        // Determine result
        let resultText = '';
        if (matches.length === 0) {
            resultText = 'No Match';
        } else if (player1Points > player2Points) {
            resultText = 'Win (Side 1)';
        } else if (player2Points > player1Points) {
            resultText = 'Win (Side 2)';
        } else {
            resultText = 'Draw';
        }
        
        csvRows.push([
            escapeCSV(player1),
            escapeCSV(player2),
            matches.length === 0 ? '0' : matches.length,
            matches.length === 0 ? '0' : player1Points.toFixed(1),
            matches.length === 0 ? '0' : player2Points.toFixed(1),
            escapeCSV(resultText)
        ].join(','));
    }
    
    // Add summary section
    csvRows.push('');
    csvRows.push('Summary');
    csvRows.push(`Date,${escapeCSV(date)}`);
    csvRows.push(`Total Player Pairs,${results.length}`);
    csvRows.push(`Total Matches,${data.totalMatches || results.reduce((sum, r) => sum + r.matches.length, 0)}`);
    csvRows.push(`Side 1 Total Points,${(data.totalPointsSide1 || 0).toFixed(1)}`);
    csvRows.push(`Side 2 Total Points,${(data.totalPointsSide2 || 0).toFixed(1)}`);
    
    // Calculate player-wise total points
    const playerPoints = new Map();
    
    for (const result of results) {
        const { player1, player2, matches } = result;
        
        // Only calculate points if matches exist
        if (matches.length > 0) {
            // Calculate points for this match
            let player1Points = 0;
            let player2Points = 0;
            
            for (const match of matches) {
                const p1Result = calculatePoints(match, player1);
                const p2Result = calculatePoints(match, player2);
                player1Points += p1Result.points;
                player2Points += p2Result.points;
            }
            
            // Add points to player totals
            playerPoints.set(player1, (playerPoints.get(player1) || 0) + player1Points);
            playerPoints.set(player2, (playerPoints.get(player2) || 0) + player2Points);
        } else {
            // Initialize with 0 if not already set (for players with no matches)
            if (!playerPoints.has(player1)) {
                playerPoints.set(player1, 0);
            }
            if (!playerPoints.has(player2)) {
                playerPoints.set(player2, 0);
            }
        }
    }
    
    // Convert to array and sort by points (descending)
    const playerPointsArray = Array.from(playerPoints.entries())
        .map(([player, points]) => ({ player, points }))
        .sort((a, b) => b.points - a.points);
    
    // Add player-wise summary section
    csvRows.push('');
    csvRows.push('Player Points Summary');
    csvRows.push('Player,Total Points');
    
    for (const { player, points } of playerPointsArray) {
        csvRows.push(`${escapeCSV(player)},${points.toFixed(1)}`);
    }
    
    // Also add in the format requested: "Player Name -> Points"
    csvRows.push('');
    csvRows.push('Player Points (Formatted)');
    for (const { player, points } of playerPointsArray) {
        csvRows.push(`${escapeCSV(player)} -> ${points.toFixed(1)}`);
    }
    
    // Create CSV content
    const csvContent = csvRows.join('\n');
    
    // Create blob and download
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' }); // BOM for Excel UTF-8 support
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    // Generate filename with date
    const dateStr = date.replace(/-/g, '');
    link.setAttribute('href', url);
    link.setAttribute('download', `chess_matches_${dateStr}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    // Clean up the URL object
    setTimeout(() => URL.revokeObjectURL(url), 100);
}
