/**
 * Game.js
 * ゲームのメインコントローラー（強化版）
 * - 配るアニメーション
 * - スコアポップアップ
 * - 紙吹雪ウィンエフェクト
 * - スマホ横向きモード対応
 */

class Game {
    constructor() {
        this.deck = [];
        this.piles = {};
        this.history = [];

        // デバイスモードを読み取り
        this.isMobile = document.body.classList.contains('mobile-mode');
        this.tableauOffsetY = this.isMobile ? 15 : GAME_CONFIG.TABLEAU_OFFSET_Y;

        this.dragState = {
            isDragging: false,
            cards: [],
            originPileId: null,
            offset: { x: 0, y: 0 },
            startPos: { x: 0, y: 0 }
        };

        this.score = 0;
        this.moves = 0;

        this.timerInterval = null;
        this.secondsElapsed = 0;
        this.lastClickTime = 0;
        this.lastClickedCardId = null;

        this.isDealing = false;

        this.ui = {
            score:      document.getElementById('score'),
            moves:      document.getElementById('moves'),
            timer:      document.getElementById('timer'),
            modeSelect: document.getElementById('mode-select'),
            undoBtn:    document.getElementById('btn-undo'),
            hintBtn:    document.getElementById('btn-hint'),
            autoBtn:    document.getElementById('btn-auto'),
            dragLayer:  document.getElementById('drag-layer'),
            winScreen:  document.getElementById('win-screen'),
            winTime:    document.getElementById('win-time'),
            winScore:   document.getElementById('win-score'),
            winMoves:   document.getElementById('win-moves'),
            scorePopupLayer: document.getElementById('score-popup-layer'),
            confettiCanvas:  document.getElementById('confetti-canvas'),
        };

        this.bindEvents();
        this.initGame();
    }

    initGame() {
        this.ui.winScreen.classList.add('hidden');
        this.ui.autoBtn.style.display = 'none';
        this.ui.hintBtn.disabled = false;

        this.resetState();
        this.createDeck();
        this.dealCardsAnimated();
        this.startTimer();
        this.updateUI();
    }

    resetState() {
        this.score = 0;
        this.moves = 0;
        this.history = [];
        this.deck = [];
        this.isDealing = false;

        document.querySelectorAll('.pile').forEach(pile => {
            Array.from(pile.children).forEach(child => {
                if (!child.classList.contains('reload-icon')) child.remove();
            });
        });
    }

    createDeck() {
        let idCounter = 0;
        SUITS.forEach(suit => {
            RANKS.forEach(rank => {
                const card = new Card(suit, rank, idCounter++);
                this.deck.push(card);
            });
        });

        this.deck = Utils.shuffle(this.deck);

        if (this.ui.modeSelect && this.ui.modeSelect.value === 'easy') {
            this.makeDeckEasy();
        }
    }

    makeDeckEasy() {
        const aces = this.deck.filter(c => c.rank === 1);
        const twos = this.deck.filter(c => c.rank === 2).slice(0, 3);
        const targetIndices = [0, 2, 5, 9, 14, 20, 27];
        const cardsToPlace = [...aces, ...twos];

        cardsToPlace.forEach((card, i) => {
            const targetIdx = targetIndices[i];
            const currentIdx = this.deck.indexOf(card);
            const temp = this.deck[targetIdx];
            this.deck[targetIdx] = card;
            this.deck[currentIdx] = temp;
        });
    }

    // ------
    // 配るアニメーション
    // ------
    dealCardsAnimated() {
        this.isDealing = true;

        // まず通常通りカードをDOMに配置
        this.dealCards();

        // stock要素の位置を起点にアニメーション
        const stockEl = document.getElementById('stock');
        const stockRect = stockEl.getBoundingClientRect();

        // tableau の全カードを収集（配る順番通り）
        const tableauCardEls = [];
        for (let i = 0; i < 7; i++) {
            const pile = document.getElementById(`tableau-${i}`);
            Array.from(pile.querySelectorAll('.card')).forEach(el => tableauCardEls.push(el));
        }

        // 各カードをstock位置からアニメ
        tableauCardEls.forEach((el, i) => {
            const finalRect = el.getBoundingClientRect();
            const dx = stockRect.left + stockRect.width  / 2 - (finalRect.left + finalRect.width  / 2);
            const dy = stockRect.top  + stockRect.height / 2 - (finalRect.top  + finalRect.height / 2);

            // 開始位置にセット（即座に）
            el.style.transition = 'none';
            el.style.transform  = `translate(${dx}px, ${dy}px) scale(0.6)`;
            el.style.opacity    = '0';

            // 遅延後に終点へアニメ
            const delay = 30 + i * 38;
            setTimeout(() => {
                el.style.transition = `transform 0.28s cubic-bezier(0.22,1,0.36,1), opacity 0.15s ease-out`;
                el.style.transform  = 'translate(0,0) scale(1)';
                el.style.opacity    = '1';
            }, delay);
        });

        // 表向きカードはフリップアニメも追加
        // （各パイルの最後のカードが表向き。配った後にフリップ）
        let cardIndex = 0;
        for (let i = 0; i < 7; i++) {
            cardIndex += i; // その列の裏向きカード分スキップ
            const topCardEl = tableauCardEls[cardIndex];
            const card = this.getCardById(parseInt(topCardEl.dataset.id));

            // フリップはその列のカードの fly-in が終わった後（+60ms バッファ）
            const flyInStartDelay = 30 + cardIndex * 38;
            const flipDelay = flyInStartDelay + 280 + 60;

            setTimeout(() => {
                // fly-in アニメのインラインスタイルをクリアしてから flip
                topCardEl.style.transition = '';
                topCardEl.style.transform  = '';
                topCardEl.style.opacity    = '';
                card.flip(true, true);
            }, flipDelay);

            cardIndex++; // 表向きカード分進める
        }

        // アニメ完了後にtransform/opacity をクリア
        const totalTime = 30 + tableauCardEls.length * 38 + 400;
        setTimeout(() => {
            tableauCardEls.forEach(el => {
                el.style.transition = '';
                el.style.transform  = '';
                el.style.opacity    = '';
            });
            this.isDealing = false;
        }, totalTime);
    }

    dealCards() {
        let cardIndex = 0;
        for (let i = 0; i < 7; i++) {
            const pileId  = `tableau-${i}`;
            const pileEl  = document.getElementById(pileId);

            for (let j = 0; j <= i; j++) {
                const card = this.deck[cardIndex++];
                card.currentPileId = pileId;
                pileEl.appendChild(card.element);
                card.element.style.top    = `${j * this.tableauOffsetY}px`;
                card.element.style.zIndex = j + 10;
                // 表向き処理はdealCardsAnimatedで遅延flipするため、ここではflipしない
                // (アニメなしの場合 = initGame以外から呼ばれた場合 のみ直接flip)
            }
        }

        const stockPile = document.getElementById('stock');
        while (cardIndex < this.deck.length) {
            const card = this.deck[cardIndex++];
            card.currentPileId = 'stock';
            card.flip(false);
            stockPile.appendChild(card.element);
            card.element.style.top = '0px';
        }
    }

    // ------
    // タイマー
    // ------
    startTimer() {
        this.stopTimer();
        this.secondsElapsed = 0;
        this.updateTimerDisplay();
        this.timerInterval = setInterval(() => {
            this.secondsElapsed++;
            this.updateTimerDisplay();
        }, 1000);
    }

    stopTimer() {
        if (this.timerInterval) clearInterval(this.timerInterval);
    }

    updateTimerDisplay() {
        const m = String(Math.floor(this.secondsElapsed / 60)).padStart(2, '0');
        const s = String(this.secondsElapsed % 60).padStart(2, '0');
        this.ui.timer.textContent = `${m}:${s}`;
    }

    // ------
    // イベント
    // ------
    bindEvents() {
        window.addEventListener('mousedown', e => { if (e.button !== 2) this.onInputStart(e); });
        window.addEventListener('mousemove', e => this.onInputMove(e));
        window.addEventListener('mouseup',   e => { if (e.button !== 2) this.onInputEnd(e); });

        window.addEventListener('touchstart', e => this.onInputStart(e.touches[0]), { passive: false });
        window.addEventListener('touchmove',  e => { e.preventDefault(); this.onInputMove(e.touches[0]); }, { passive: false });
        window.addEventListener('touchend',   e => this.onInputEnd(e.changedTouches[0]));

        window.addEventListener('contextmenu', e => {
            const cardEl = e.target.closest('.card');
            if (cardEl) {
                e.preventDefault();
                const card = this.getCardById(parseInt(cardEl.dataset.id));
                if (card && card.isFaceUp) this.autoMoveToFoundation(card);
            }
        });

        window.addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                this.undo();
            }
            if (e.key.toLowerCase() === 'h') this.showHint();
        });

        this.ui.modeSelect.addEventListener('change', () => {
            if (confirm("モードを変更して新しいゲームを始めますか？")) {
                this.initGame();
            } else {
                this.ui.modeSelect.value = this.ui.modeSelect.value === 'easy' ? 'normal' : 'easy';
            }
        });

        document.getElementById('btn-new-game').addEventListener('click', () => {
            if (confirm("新しいゲームを始めますか？")) this.initGame();
        });
        document.getElementById('btn-play-again').addEventListener('click', () => this.initGame());
        document.getElementById('btn-home').addEventListener('click', () => showHomeScreen());
        document.getElementById('btn-win-home').addEventListener('click', () => showHomeScreen());

        this.ui.undoBtn.addEventListener('click', () => this.undo());
        this.ui.hintBtn.addEventListener('click', () => this.showHint());
        this.ui.autoBtn.addEventListener('click', () => this.executeAutoComplete());
    }

    // ------
    // アニメーション付き移動
    // ------
    animateMove(cards, domUpdateCallback) {
        if (!cards || cards.length === 0) {
            domUpdateCallback();
            return;
        }

        const initialRects = cards.map(c => {
            c.element.getAnimations().forEach(a => a.finish());
            return c.element.getBoundingClientRect();
        });

        domUpdateCallback();

        cards.forEach((c, i) => {
            const finalRect = c.element.getBoundingClientRect();
            const dx = initialRects[i].left - finalRect.left;
            const dy = initialRects[i].top  - finalRect.top;

            if (dx === 0 && dy === 0) return;

            const originalZ = c.element.style.zIndex;
            c.element.style.zIndex = 9999 + i;

            const anim = c.element.animate([
                { transform: `translate(${dx}px, ${dy}px)` },
                { transform: 'translate(0px, 0px)' }
            ], {
                duration: GAME_CONFIG.ANIMATION_SPEED || 200,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
            });

            anim.onfinish = () => { c.element.style.zIndex = originalZ; };
        });
    }

    // ------
    // ドラッグ開始
    // ------
    onInputStart(e) {
        if (this.isDealing) return;

        const target = document.elementFromPoint(e.clientX, e.clientY);
        if (!target) return;

        const stockPile = target.closest('#stock');
        if (stockPile) { this.handleStockClick(); return; }

        const cardEl = target.closest('.card');
        if (!cardEl) return;

        const card = this.getCardById(parseInt(cardEl.dataset.id));
        if (!card.isFaceUp || card.currentPileId === 'stock') return;

        if (card.currentPileId === 'waste' || card.currentPileId.startsWith('foundation')) {
            const pileEl = document.getElementById(card.currentPileId);
            if (pileEl.lastElementChild !== card.element) return;
        }

        this.startDrag(card, e.clientX, e.clientY);
    }

    startDrag(card, clientX, clientY) {
        const pileEl       = document.getElementById(card.currentPileId);
        const cardsInPile  = Array.from(pileEl.children).filter(el => el.classList.contains('card'));
        const startIndex   = cardsInPile.indexOf(card.element);
        const movingElements = cardsInPile.slice(startIndex);
        const movingCards  = movingElements.map(el => this.getCardById(parseInt(el.dataset.id)));

        this.dragState = {
            isDragging:   true,
            cards:        movingCards,
            originPileId: card.currentPileId,
            startPos:     { x: clientX, y: clientY },
            offset: {
                x: clientX - card.element.getBoundingClientRect().left,
                y: clientY - card.element.getBoundingClientRect().top
            }
        };

        movingCards.forEach((c, index) => {
            const rect = c.element.getBoundingClientRect();
            c.setDragging(true);
            this.ui.dragLayer.appendChild(c.element);
            c.element.style.position = 'absolute';
            c.element.style.left     = `${rect.left}px`;
            c.element.style.top      = `${rect.top}px`;
            c.element.style.zIndex   = 9999 + index;
            c.element.style.width    = 'var(--card-base-width)';
        });

        this.highlightValidTargets(movingCards[0]);

        if (this.dragState.originPileId === 'waste') this.updateWasteLayout();
    }

    highlightValidTargets(leadCard) {
        const allPiles = [...document.querySelectorAll('.tableau'), ...document.querySelectorAll('.foundation')];
        allPiles.forEach(pile => {
            if (pile.id !== leadCard.currentPileId && this.validateMove(leadCard, pile)) {
                pile.classList.add('valid-drop-target');
            }
        });
    }

    removeTargetHighlights() {
        document.querySelectorAll('.valid-drop-target').forEach(el => el.classList.remove('valid-drop-target'));
    }

    onInputMove(e) {
        if (!this.dragState.isDragging) return;
        const { x, y } = this.dragState.offset;
        const newLeft = e.clientX - x;
        const newTop  = e.clientY - y;

        this.dragState.cards.forEach((card, index) => {
            card.element.style.left = `${newLeft}px`;
            card.element.style.top  = `${newTop + (index * this.tableauOffsetY)}px`;
        });
    }

    onInputEnd(e) {
        if (!this.dragState.isDragging) return;

        const clientX = e.clientX ?? (e.changedTouches?.[0]?.clientX);
        const clientY = e.clientY ?? (e.changedTouches?.[0]?.clientY);

        this.removeTargetHighlights();

        const dist     = Math.hypot(clientX - this.dragState.startPos.x, clientY - this.dragState.startPos.y);
        const leadCard = this.dragState.cards[0];

        if (dist < 5) {
            this.cancelMove();
            const now = Date.now();
            if (this.lastClickTime && (now - this.lastClickTime) < GAME_CONFIG.DOUBLE_CLICK_DELAY && this.lastClickedCardId === leadCard.id) {
                this.autoMoveToFoundation(leadCard);
                this.lastClickTime = 0;
            } else {
                this.lastClickTime = now;
                this.lastClickedCardId = leadCard.id;
            }
        } else {
            this.attemptDrop(clientX, clientY);
            this.lastClickTime = 0;
        }

        const isStuck = this.dragState.cards.some(c => c.element.parentElement === this.ui.dragLayer);
        if (isStuck) this.cancelMove();

        this.dragState.isDragging = false;
        this.dragState.cards      = [];
    }

    autoMoveToFoundation(card) {
        const pileEl = document.getElementById(card.currentPileId);
        if (pileEl.lastElementChild !== card.element) return;

        for (let i = 0; i < 4; i++) {
            const targetPile = document.getElementById(`foundation-${i}`);
            this.dragState.cards = [card];
            if (this.validateMove(card, targetPile)) {
                this.dragState.originPileId = card.currentPileId;
                this.executeMove(targetPile.id);
                this.dragState.cards = [];
                return;
            }
        }
        this.dragState.cards = [];
    }

    showHint() {
        document.querySelectorAll('.hint-active').forEach(el => el.classList.remove('hint-active'));

        const movableCards = this.deck.filter(c => c.isFaceUp && c.currentPileId !== 'stock');
        const allPiles = [
            ...document.querySelectorAll('.foundation'),
            ...document.querySelectorAll('.tableau')
        ];

        let bestMoveCard = null;

        for (const card of movableCards) {
            const origCards = this.dragState.cards;
            const pileEl = document.getElementById(card.currentPileId);
            const cardsInPile = Array.from(pileEl.children).filter(el => el.classList.contains('card'));
            const startIndex = cardsInPile.indexOf(card.element);
            const movingCards = startIndex >= 0
                ? cardsInPile.slice(startIndex).map(el => this.getCardById(parseInt(el.dataset.id)))
                : [card];

            this.dragState.cards = movingCards;
            let isUsefulMove = false;

            for (const pile of allPiles) {
                if (pile.id === card.currentPileId) continue;
                if (this.validateMove(card, pile)) {
                    const targetType = pile.id.split('-')[0];
                    const originType = card.currentPileId.split('-')[0];
                    if (targetType === 'foundation') {
                        isUsefulMove = true;
                    } else if (targetType === 'tableau') {
                        if (originType === 'waste') isUsefulMove = true;
                        else if (originType === 'tableau') {
                            if (startIndex > 0) {
                                const below = this.getCardById(parseInt(cardsInPile[startIndex - 1].dataset.id));
                                if (!below.isFaceUp) isUsefulMove = true;
                                else isUsefulMove = true;
                            } else {
                                if (pile.children.length > 0) isUsefulMove = true;
                            }
                        }
                    }
                    if (isUsefulMove) break;
                }
            }

            this.dragState.cards = origCards;

            if (isUsefulMove) { bestMoveCard = card; break; }
        }

        if (bestMoveCard) {
            bestMoveCard.element.classList.add('hint-active');
            setTimeout(() => bestMoveCard.element.classList.remove('hint-active'), 1800);
        } else {
            const stockPile  = document.getElementById('stock');
            const wastePile  = document.getElementById('waste');
            const hasStock   = Array.from(stockPile.children).some(el => el.classList.contains('card'));
            if (hasStock || wastePile.children.length > 0) {
                stockPile.classList.add('hint-active');
                setTimeout(() => stockPile.classList.remove('hint-active'), 1800);
            } else {
                alert("これ以上動かせるカードがありません！Undoで戻るか、New Gameを押してください。");
            }
        }
    }

    attemptDrop(x, y) {
        const leadCard = this.dragState.cards[0];
        const leadRect = leadCard.element.getBoundingClientRect();

        let bestTarget = null;
        let maxArea    = 0;

        const allPiles = [
            ...document.querySelectorAll('.tableau'),
            ...document.querySelectorAll('.foundation')
        ];

        allPiles.forEach(pile => {
            const targetRect = pile.lastElementChild
                ? pile.lastElementChild.getBoundingClientRect()
                : pile.getBoundingClientRect();
            const area = Utils.getIntersectionArea(leadRect, targetRect);
            if (area > maxArea) { maxArea = area; bestTarget = pile; }
        });

        if (bestTarget && this.validateMove(leadCard, bestTarget)) {
            this.executeMove(bestTarget.id);
        } else {
            this.cancelMove();
        }
    }

    validateMove(card, targetPileEl) {
        const targetId = targetPileEl.id;
        const { type: targetType } = Utils.parsePileId(targetId);

        const topCardEl = targetPileEl.lastElementChild;
        let topCard = null;
        if (topCardEl && topCardEl.classList.contains('card')) {
            topCard = this.getCardById(parseInt(topCardEl.dataset.id));
        }

        if (targetType === 'foundation') {
            if (this.dragState.cards.length > 1) return false;
            const targetSuit  = targetPileEl.dataset.suit;
            const currentRank = topCard ? topCard.rank : 0;
            return card.canPlaceOnFoundation(targetSuit, currentRank);
        }

        if (targetType === 'tableau') {
            if (!topCard) return card.rank === 13;
            return card.canPlaceOnTableau(topCard);
        }

        return false;
    }

    executeMove(targetPileId) {
        const moveRecord = {
            cards:   this.dragState.cards.map(c => c.id),
            from:    this.dragState.originPileId,
            to:      targetPileId,
            score:   this.score,
            flipped: false
        };

        const targetPile = document.getElementById(targetPileId);
        const { type: targetType } = Utils.parsePileId(targetPileId);

        this.animateMove(this.dragState.cards, () => {
            this.dragState.cards.forEach(card => {
                card.setDragging(false);
                card.element.style.position = 'absolute';
                card.element.style.left     = '0';

                if (targetType === 'tableau') {
                    const count = targetPile.children.length;
                    card.element.style.top    = `${count * this.tableauOffsetY}px`;
                    card.element.style.zIndex = 10 + count;
                } else {
                    card.element.style.top    = '0px';
                    card.element.style.zIndex = 10;
                }

                card.element.style.width = '';
                targetPile.appendChild(card.element);
                card.currentPileId = targetPileId;
            });

            if (targetPileId === 'waste') this.updateWasteLayout();
        });

        // 移動後のバウンスエフェクト
        const movedCard = this.dragState.cards[0];
        setTimeout(() => movedCard.playDropEffect(), 220);

        // 元パイルのトップカードをめくる
        const originPile = document.getElementById(this.dragState.originPileId);
        if (originPile.classList.contains('tableau') && originPile.children.length > 0) {
            const lastEl   = originPile.lastElementChild;
            const lastCard = this.getCardById(parseInt(lastEl.dataset.id));
            if (!lastCard.isFaceUp) {
                // アニメーション付きフリップ（少し遅延）
                setTimeout(() => lastCard.flip(true, true), 180);
                moveRecord.flipped = true;
                this.addScore(SCORING.TURN_OVER_TABLEAU_CARD, lastCard.element);
            }
        }

        if (targetType === 'foundation') {
            this.addScore(SCORING.TABLEAU_TO_FOUNDATION, movedCard.element);
        }

        this.history.push(moveRecord);
        this.moves++;
        this.updateUI();

        this.checkWinCondition();
        this.checkAutoCompleteAvailable();
    }

    cancelMove() {
        const originPile = document.getElementById(this.dragState.originPileId);
        if (!originPile) return;

        const { type: originType } = Utils.parsePileId(this.dragState.originPileId);
        const startIndex = originPile.children.length;

        this.animateMove(this.dragState.cards, () => {
            this.dragState.cards.forEach((card, i) => {
                card.setDragging(false);
                card.element.style.position = 'absolute';
                card.element.style.left     = '0';
                card.element.style.width    = '';

                if (originType === 'tableau') {
                    card.element.style.top    = `${(startIndex + i) * this.tableauOffsetY}px`;
                    card.element.style.zIndex = 10 + startIndex + i;
                } else {
                    card.element.style.top    = '0px';
                    card.element.style.zIndex = 10;
                }

                originPile.appendChild(card.element);
            });

            if (this.dragState.originPileId === 'waste') this.updateWasteLayout();
        });
    }

    handleStockClick() {
        const stockPile  = document.getElementById('stock');
        const wastePile  = document.getElementById('waste');
        const stockCards = Array.from(stockPile.children).filter(el => el.classList.contains('card'));

        if (stockCards.length === 0) {
            if (wastePile.children.length === 0) {
                // 完全に空 → シェイク
                stockPile.classList.remove('empty-shake');
                void stockPile.offsetWidth;
                stockPile.classList.add('empty-shake');
                setTimeout(() => stockPile.classList.remove('empty-shake'), 450);
                return;
            }

            const wasteCards = Array.from(wastePile.children)
                .reverse()
                .map(el => this.getCardById(parseInt(el.dataset.id)));

            this.animateMove(wasteCards, () => {
                wasteCards.forEach(card => {
                    card.flip(false);
                    card.currentPileId          = 'stock';
                    card.element.style.left     = '0px';
                    card.element.style.top      = '0px';
                    stockPile.appendChild(card.element);
                });
            });
            this.history.push({ type: 'recycle', score: this.score });

        } else {
            const cardEl = stockCards[stockCards.length - 1];
            const card   = this.getCardById(parseInt(cardEl.dataset.id));

            this.animateMove([card], () => {
                card.flip(true);
                card.currentPileId = 'waste';
                wastePile.appendChild(card.element);
                this.updateWasteLayout();
            });

            this.history.push({ type: 'draw', cardId: card.id, from: 'stock', to: 'waste' });
        }

        this.moves++;
        this.updateUI();
        this.checkAutoCompleteAvailable();
    }

    undo() {
        if (this.history.length === 0) return;
        const lastMove  = this.history.pop();
        const stockPile = document.getElementById('stock');
        const wastePile = document.getElementById('waste');

        if (lastMove.type === 'recycle') {
            const cards = Array.from(stockPile.children)
                .filter(c => c.classList.contains('card'))
                .reverse()
                .map(el => this.getCardById(parseInt(el.dataset.id)));

            this.animateMove(cards, () => {
                cards.forEach(card => {
                    card.flip(true);
                    card.currentPileId = 'waste';
                    wastePile.appendChild(card.element);
                });
                this.updateWasteLayout();
            });
            this.score = lastMove.score;

        } else if (lastMove.type === 'draw') {
            const card     = this.getCardById(lastMove.cardId);
            const fromPile = document.getElementById(lastMove.from);

            this.animateMove([card], () => {
                card.flip(false);
                card.currentPileId      = lastMove.from;
                card.element.style.left = '0px';
                fromPile.appendChild(card.element);
                this.updateWasteLayout();
            });

        } else if (lastMove.cards) {
            const fromPile = document.getElementById(lastMove.from);
            const { type: fromType } = Utils.parsePileId(lastMove.from);
            const cards = lastMove.cards.map(id => this.getCardById(id));

            this.animateMove(cards, () => {
                cards.forEach(card => {
                    const count = fromPile.children.length;
                    if (fromType === 'tableau') {
                        card.element.style.top    = `${count * this.tableauOffsetY}px`;
                        card.element.style.zIndex = 10 + count;
                    } else {
                        card.element.style.top    = '0px';
                    }
                    card.currentPileId = lastMove.from;
                    fromPile.appendChild(card.element);
                });
                if (lastMove.from === 'waste') this.updateWasteLayout();
            });

            if (lastMove.flipped) {
                const cardsInPile = Array.from(fromPile.children).filter(el => el.classList.contains('card'));
                const targetIndex = cardsInPile.length - lastMove.cards.length - 1;
                if (targetIndex >= 0) {
                    const c = this.getCardById(parseInt(cardsInPile[targetIndex].dataset.id));
                    c.flip(false);
                }
            }
            this.score = lastMove.score;
        }

        this.updateUI();
        this.checkAutoCompleteAvailable();
    }

    getCardById(id) {
        return this.deck.find(c => c.id === id);
    }

    updateUI() {
        this.ui.score.textContent   = this.score;
        this.ui.moves.textContent   = this.moves;
        this.ui.undoBtn.disabled    = this.history.length === 0;
    }

    // ------
    // スコアポップアップ
    // ------
    addScore(amount, cardEl) {
        this.score += amount;

        if (!cardEl || !this.ui.scorePopupLayer) return;

        const rect   = cardEl.getBoundingClientRect();
        const popup  = document.createElement('div');
        popup.className   = 'score-popup';
        popup.textContent = amount > 0 ? `+${amount}` : `${amount}`;
        popup.style.left  = `${rect.left + rect.width / 2 - 18}px`;
        popup.style.top   = `${rect.top}px`;
        popup.style.color = amount > 0 ? '#f1c40f' : '#e74c3c';

        this.ui.scorePopupLayer.appendChild(popup);
        setTimeout(() => popup.remove(), 950);
    }

    // ------
    // 勝利判定 & 紙吹雪
    // ------
    checkWinCondition() {
        let foundationCount = 0;
        for (let i = 0; i < 4; i++) {
            foundationCount += document.getElementById(`foundation-${i}`).children.length;
        }

        if (foundationCount === 52) {
            this.stopTimer();
            this.ui.autoBtn.style.display = 'none';
            this.ui.hintBtn.disabled = true;

            this.ui.winTime.textContent  = this.ui.timer.textContent;
            this.ui.winScore.textContent = this.score;
            this.ui.winMoves.textContent = this.moves;

            // 少し遅らせてからウィン画面 & 紙吹雪
            setTimeout(() => {
                this.ui.winScreen.classList.remove('hidden');
                this.launchConfetti();
            }, 400);
        }
    }

    launchConfetti() {
        const canvas = this.ui.confettiCanvas;
        canvas.style.display = 'block';
        canvas.width  = window.innerWidth;
        canvas.height = window.innerHeight;
        const ctx = canvas.getContext('2d');

        const suits  = ['♠','♥','♦','♣'];
        const colors = ['#f1c40f','#e74c3c','#3498db','#2ecc71','#9b59b6','#e67e22','#ffffff'];

        const particles = Array.from({ length: 120 }, () => ({
            x:        Math.random() * canvas.width,
            y:        -20 - Math.random() * 100,
            vx:       (Math.random() - 0.5) * 5,
            vy:       Math.random() * 3.5 + 2,
            color:    colors[Math.floor(Math.random() * colors.length)],
            suit:     suits[Math.floor(Math.random() * suits.length)],
            size:     Math.random() * 14 + 10,
            rotation: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.15,
            opacity:  1,
        }));

        let frame = 0;
        const maxFrames = 220;

        const animate = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            particles.forEach(p => {
                p.x        += p.vx;
                p.y        += p.vy;
                p.rotation += p.rotSpeed;
                p.vy       += 0.06;
                p.vx       *= 0.995;

                if (frame > 140) p.opacity = Math.max(0, p.opacity - 0.015);

                ctx.save();
                ctx.globalAlpha = p.opacity;
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rotation);
                ctx.fillStyle = p.color;
                ctx.font      = `bold ${p.size}px Times New Roman`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(p.suit, 0, 0);
                ctx.restore();
            });

            frame++;
            if (frame < maxFrames) {
                requestAnimationFrame(animate);
            } else {
                canvas.style.display = 'none';
                ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
        };

        requestAnimationFrame(animate);
    }

    checkAutoCompleteAvailable() {
        const stock = document.getElementById('stock');
        const waste = document.getElementById('waste');

        const hasStockCards = Array.from(stock.children).some(el => el.classList.contains('card'));
        if (hasStockCards || waste.children.length > 0) {
            this.ui.autoBtn.style.display = 'none';
            return;
        }

        const tableaus = document.querySelectorAll('.tableau');
        for (let t of tableaus) {
            const cards = Array.from(t.children).filter(c => c.classList.contains('card'));
            for (let cEl of cards) {
                const card = this.getCardById(parseInt(cEl.dataset.id));
                if (!card.isFaceUp) {
                    this.ui.autoBtn.style.display = 'none';
                    return;
                }
            }
        }

        this.ui.autoBtn.style.display = 'inline-block';
    }

    async executeAutoComplete() {
        this.ui.autoBtn.style.display = 'none';
        let isMoving = true;

        while (isMoving) {
            isMoving = false;
            for (let i = 0; i < 7; i++) {
                const pile = document.getElementById(`tableau-${i}`);
                if (pile.children.length === 0) continue;

                const lastEl = pile.lastElementChild;
                if (!lastEl.classList.contains('card')) continue;

                const card = this.getCardById(parseInt(lastEl.dataset.id));

                for (let j = 0; j < 4; j++) {
                    const targetPile = document.getElementById(`foundation-${j}`);
                    this.dragState.cards = [card];

                    if (this.validateMove(card, targetPile)) {
                        this.dragState.originPileId = card.currentPileId;
                        this.executeMove(targetPile.id);
                        isMoving = true;
                        await Utils.sleep(100);
                        break;
                    }
                }
                if (isMoving) break;
            }
        }
        this.dragState.cards = [];
    }

    updateWasteLayout() {
        const wastePile = document.getElementById('waste');
        if (!wastePile) return;

        const cards = Array.from(wastePile.children).filter(el => el.classList.contains('card'));
        cards.forEach(el => el.getAnimations().forEach(a => a.finish()));

        const initialRects = cards.map(el => el.getBoundingClientRect());

        cards.forEach((el, index) => {
            let shift = 0;
            if      (cards.length === 1) shift = 0;
            else if (cards.length === 2) shift = index === 0 ? 0 : 1;
            else {
                if      (index === cards.length - 1) shift = 2;
                else if (index === cards.length - 2) shift = 1;
                else shift = 0;
            }
            el.style.left   = `${shift * 20}px`;
            el.style.zIndex = 10 + index;
        });

        cards.forEach((el, i) => {
            const finalRect = el.getBoundingClientRect();
            const dx = initialRects[i].left - finalRect.left;
            if (dx !== 0) {
                el.animate([
                    { transform: `translateX(${dx}px)` },
                    { transform: 'translateX(0)' }
                ], { duration: GAME_CONFIG.ANIMATION_SPEED || 200, easing: 'ease-out' });
            }
        });
    }
}

// =========================================
// ホーム画面制御 + 全画面 + 向きロック
// =========================================

/**
 * 全画面リクエスト（ブラウザ差異を吸収）
 */
async function requestFullscreen(el) {
    try {
        if      (el.requestFullscreen)       await el.requestFullscreen();
        else if (el.webkitRequestFullscreen)  await el.webkitRequestFullscreen();
        else if (el.mozRequestFullScreen)     await el.mozRequestFullScreen();
        else if (el.msRequestFullscreen)      await el.msRequestFullscreen();
    } catch (e) {
        console.warn('Fullscreen request failed:', e);
    }
}

/**
 * 全画面終了
 */
async function exitFullscreen() {
    try {
        const exitFn = document.exitFullscreen
            || document.webkitExitFullscreen
            || document.mozCancelFullScreen
            || document.msExitFullscreen;
        if (exitFn) await exitFn.call(document);
    } catch (e) {}
}

/**
 * 横向きにロック（Screen Orientation API）
 * iOS Safari は非対応なので、未対応の場合は手動案内にフォールバック
 */
async function lockLandscape() {
    try {
        if (screen.orientation && screen.orientation.lock) {
            await screen.orientation.lock('landscape');
            return true;
        }
    } catch (e) {
        // SecurityError（フルスクリーン前に呼んだ等）または NotSupportedError
        console.warn('Orientation lock failed:', e.name, e.message);
    }
    return false;
}

/**
 * iOS Safari 向け：<meta name="apple-mobile-web-app-capable"> を動的に追加して
 * ホーム画面追加時にフルスクリーン動作させる
 */
function applyIosFullscreenMeta() {
    if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) {
        const m1 = document.createElement('meta');
        m1.name    = 'apple-mobile-web-app-capable';
        m1.content = 'yes';
        document.head.appendChild(m1);
    }
    if (!document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')) {
        const m2 = document.createElement('meta');
        m2.name    = 'apple-mobile-web-app-status-bar-style';
        m2.content = 'black-fullscreen';
        document.head.appendChild(m2);
    }
}

function showHomeScreen() {
    const app  = document.getElementById('app');
    const home = document.getElementById('home-screen');

    app.classList.add('hidden');
    home.style.display = 'flex';

    if (window._gameInstance) {
        window._gameInstance.stopTimer();
    }

    // フルスクリーン終了
    exitFullscreen();
}

async function startGame(deviceType) {
    const home = document.getElementById('home-screen');
    const app  = document.getElementById('app');

    document.body.classList.remove('mobile-mode', 'pc-mode');
    document.body.classList.add(`${deviceType}-mode`);
    document.body.dataset.device = deviceType;

    home.style.display = 'none';
    app.classList.remove('hidden');

    if (deviceType === 'mobile') {
        applyIosFullscreenMeta();

        // ① まず全画面リクエスト
        await requestFullscreen(document.documentElement);

        // ② 全画面になってから向きロック（少し遅らせると成功しやすい）
        setTimeout(async () => {
            const locked = await lockLandscape();
            if (!locked) {
                // ロック不可（iOS Safari など）→ 手動回転案内を表示
                checkOrientation();
            }
        }, 300);

        // ③ ユーザーが全画面から出た場合に再リクエスト
        document.addEventListener('fullscreenchange',     onFullscreenChange);
        document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    }

    window._gameInstance = new Game();
}

/**
 * フルスクリーンが解除されたら「全画面に戻る」バナーを表示
 */
function onFullscreenChange() {
    const isFs = !!(
        document.fullscreenElement    ||
        document.webkitFullscreenElement
    );

    let banner = document.getElementById('fs-banner');

    if (!isFs && document.body.dataset.device === 'mobile') {
        // バナーがなければ作る
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'fs-banner';
            banner.innerHTML = `
                <span>全画面に戻る</span>
                <button onclick="
                    requestFullscreen(document.documentElement);
                    document.getElementById('fs-banner').style.display='none';
                ">▶ 全画面</button>
            `;
            document.body.appendChild(banner);
        }
        banner.style.display = 'flex';
    } else if (banner) {
        banner.style.display = 'none';
    }
}

/**
 * 向きが縦のとき警告を出す（向きロック非対応端末向け）
 */
function checkOrientation() {
    const warn = document.getElementById('rotate-warning');

    const update = () => {
        const portrait = window.innerHeight > window.innerWidth;
        warn.classList.toggle('hidden', !portrait);
    };

    update();
    window.addEventListener('resize', update);
}

// ------
// ホームボタンのイベント
// ------
window.onload = () => {
    document.getElementById('btn-pc').addEventListener('click', () => startGame('pc'));
    document.getElementById('btn-mobile').addEventListener('click', () => startGame('mobile'));
};
