import { useCallback, useEffect, useMemo, useState } from 'react'
import './App.css'

type Suit = 'HEARTS' | 'DIAMONDS' | 'CLUBS' | 'SPADES'

type ApiCard = {
  code: string
  image: string
  value: string
  suit: Suit
}

type CardType = ApiCard & {
  id: string
  faceUp: boolean
}

type Selection =
  | { from: 'waste'; card: CardType }
  | { from: 'tableau'; pileIndex: number; cardIndex: number; card: CardType }

type GameState = {
  stock: CardType[]
  waste: CardType[]
  tableau: CardType[][]
  foundations: CardType[][]
  selected: Selection | null
  moves: number
  message: string
}

type DeckApiResponse = {
  success: boolean
  cards: ApiCard[]
}

const API_URL = 'https://deckofcardsapi.com/api/deck/new/draw/?count=52'

const CARD_BACK = 'https://deckofcardsapi.com/static/img/back.png'

const VALUE_TO_RANK: Record<string, number> = {
  ACE: 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  JACK: 11,
  QUEEN: 12,
  KING: 13,
}

const SUIT_SYMBOL: Record<Suit, string> = {
  HEARTS: '♥',
  DIAMONDS: '♦',
  CLUBS: '♣',
  SPADES: '♠',
}

function rank(card: CardType) {
  return VALUE_TO_RANK[card.value]
}

function isRed(card: CardType) {
  return card.suit === 'HEARTS' || card.suit === 'DIAMONDS'
}

function canMoveToTableau(card: CardType, pile: CardType[]) {
  if (pile.length === 0) return rank(card) === 13

  const top = pile[pile.length - 1]
  return top.faceUp && isRed(card) !== isRed(top) && rank(card) + 1 === rank(top)
}

function canMoveToFoundation(card: CardType, pile: CardType[]) {
  if (pile.length === 0) return rank(card) === 1

  const top = pile[pile.length - 1]
  return card.suit === top.suit && rank(card) === rank(top) + 1
}

function flipTopCard(tableau: CardType[][], pileIndex: number) {
  return tableau.map((pile, index) => {
    if (index !== pileIndex || pile.length === 0) return pile

    const topIndex = pile.length - 1
    if (pile[topIndex].faceUp) return pile

    return pile.map((card, cardIndex) =>
      cardIndex === topIndex ? { ...card, faceUp: true } : card,
    )
  })
}

function buildInitialGame(apiCards: ApiCard[]): GameState {
  const cards: CardType[] = apiCards.map((card, index) => ({
    ...card,
    id: `${card.code}-${index}`,
    faceUp: false,
  }))

  const tableau: CardType[][] = Array.from({ length: 7 }, () => [])
  let cursor = 0

  for (let pileIndex = 0; pileIndex < 7; pileIndex++) {
    for (let amount = 0; amount <= pileIndex; amount++) {
      const card = cards[cursor]
      tableau[pileIndex].push({
        ...card,
        faceUp: amount === pileIndex,
      })
      cursor++
    }
  }

  return {
    stock: cards.slice(cursor),
    waste: [],
    tableau,
    foundations: [[], [], [], []],
    selected: null,
    moves: 0,
    message: 'Kattints a húzópaklira, vagy pakolj csökkenő sorrendben, váltott színnel.',
  }
}

function removeSelectedCard(game: GameState, selected: Selection) {
  if (selected.from === 'waste') {
    return {
      waste: game.waste.slice(0, -1),
      tableau: game.tableau,
      movingCards: [game.waste[game.waste.length - 1]],
    }
  }

  const movingCards = game.tableau[selected.pileIndex].slice(selected.cardIndex)
  let tableau = game.tableau.map((pile, index) =>
    index === selected.pileIndex ? pile.slice(0, selected.cardIndex) : pile,
  )

  tableau = flipTopCard(tableau, selected.pileIndex)

  return {
    waste: game.waste,
    tableau,
    movingCards,
  }
}

function Card({
  card,
  selected,
  onClick,
}: {
  card: CardType
  selected: boolean
  onClick?: () => void
}) {
  return (
    <button
      className={`card ${selected ? 'selected' : ''} ${!card.faceUp ? 'back-card' : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        onClick?.()
      }}
      type="button"
      title={card.faceUp ? `${card.value} ${card.suit}` : 'Lefordított lap'}
    >
      {card.faceUp ? (
        <img src={card.image} alt={`${card.value} ${card.suit}`} draggable="false" />
      ) : (
        <img src={CARD_BACK} alt="Lefordított lap" draggable="false" />
      )}
    </button>
  )
}

function EmptyPile({ label }: { label: string }) {
  return <div className="empty-pile">{label}</div>
}

export default function App() {
  const [game, setGame] = useState<GameState | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [won, setWon] = useState(false)

  const foundationCount = useMemo(() => {
    return game?.foundations.reduce((sum, pile) => sum + pile.length, 0) ?? 0
  }, [game])

  const startNewGame = useCallback(async () => {
    setLoading(true)
    setError('')
    setWon(false)

    try {
      const response = await fetch(API_URL)
      const data = (await response.json()) as DeckApiResponse

      if (!data.success || data.cards.length !== 52) {
        throw new Error('A Deck of Cards API nem adott vissza teljes paklit.')
      }

      setGame(buildInitialGame(data.cards))
    } catch {
      setError('Nem sikerült lekérni a paklit. Ellenőrizd az internetkapcsolatot, aztán próbáld újra.')
      setGame(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void startNewGame()
  }, [startNewGame])

  useEffect(() => {
    if (foundationCount === 52) setWon(true)
  }, [foundationCount])

  const handleStockClick = () => {
    setGame((prev) => {
      if (!prev) return prev

      if (prev.stock.length === 0) {
        if (prev.waste.length === 0) return prev

        return {
          ...prev,
          stock: [...prev.waste].reverse().map((card) => ({ ...card, faceUp: false })),
          waste: [],
          selected: null,
          moves: prev.moves + 1,
          message: 'Visszafordítottad a dobópaklit.',
        }
      }

      const drawnCard = { ...prev.stock[prev.stock.length - 1], faceUp: true }

      return {
        ...prev,
        stock: prev.stock.slice(0, -1),
        waste: [...prev.waste, drawnCard],
        selected: null,
        moves: prev.moves + 1,
        message: 'Húztál egy lapot.',
      }
    })
  }

  const handleWasteClick = () => {
    setGame((prev) => {
      if (!prev || prev.waste.length === 0) return prev

      const card = prev.waste[prev.waste.length - 1]

      if (prev.selected?.from === 'waste') {
        return { ...prev, selected: null, message: 'Kijelölés törölve.' }
      }

      return {
        ...prev,
        selected: { from: 'waste', card },
        message: `${card.value} ${SUIT_SYMBOL[card.suit]} kijelölve.`,
      }
    })
  }

  const handleTableauCardClick = (pileIndex: number, cardIndex: number) => {
    setGame((prev) => {
      if (!prev) return prev

      const card = prev.tableau[pileIndex][cardIndex]
      if (!card.faceUp) return prev

      if (
        prev.selected?.from === 'tableau' &&
        prev.selected.pileIndex === pileIndex &&
        prev.selected.cardIndex === cardIndex
      ) {
        return { ...prev, selected: null, message: 'Kijelölés törölve.' }
      }

      return {
        ...prev,
        selected: { from: 'tableau', pileIndex, cardIndex, card },
        message: `${card.value} ${SUIT_SYMBOL[card.suit]} kijelölve.`,
      }
    })
  }

  const handleTableauPileClick = (targetPileIndex: number) => {
    setGame((prev) => {
      if (!prev) return prev

      const targetPile = prev.tableau[targetPileIndex]

      if (!prev.selected) {
        const topCard = targetPile[targetPile.length - 1]

        if (topCard && !topCard.faceUp) {
          return {
            ...prev,
            tableau: flipTopCard(prev.tableau, targetPileIndex),
            moves: prev.moves + 1,
            message: 'Felfordítottál egy lapot.',
          }
        }

        return prev
      }

      const selected = prev.selected

      if (selected.from === 'tableau' && selected.pileIndex === targetPileIndex) {
        return { ...prev, selected: null, message: 'Kijelölés törölve.' }
      }

      if (!canMoveToTableau(selected.card, targetPile)) {
        return {
          ...prev,
          selected: null,
          message: 'Ide nem rakható. Csökkenő sorrend és váltott szín kell, üres helyre pedig király.',
        }
      }

      const { waste, tableau, movingCards } = removeSelectedCard(prev, selected)
      const newTableau = tableau.map((pile, index) =>
        index === targetPileIndex ? [...pile, ...movingCards] : pile,
      )

      return {
        ...prev,
        waste,
        tableau: newTableau,
        selected: null,
        moves: prev.moves + 1,
        message: 'Szép pakolás 😎',
      }
    })
  }

  const handleFoundationClick = (foundationIndex: number) => {
    setGame((prev) => {
      if (!prev || !prev.selected) return prev

      const selected = prev.selected
      const foundationPile = prev.foundations[foundationIndex]

      if (selected.from === 'tableau') {
        const sourcePile = prev.tableau[selected.pileIndex]
        const isTopCard = selected.cardIndex === sourcePile.length - 1

        if (!isTopCard) {
          return {
            ...prev,
            selected: null,
            message: 'Alapra csak az adott oszlop legfelső lapját rakhatod.',
          }
        }
      }

      if (!canMoveToFoundation(selected.card, foundationPile)) {
        return {
          ...prev,
          selected: null,
          message: 'Az alapokra ásztól királyig, azonos színnel/szimbólummal lehet pakolni.',
        }
      }

      const { waste, tableau, movingCards } = removeSelectedCard(prev, selected)
      const movedCard = { ...movingCards[0], faceUp: true }

      const foundations = prev.foundations.map((pile, index) =>
        index === foundationIndex ? [...pile, movedCard] : pile,
      )

      return {
        ...prev,
        waste,
        tableau,
        foundations,
        selected: null,
        moves: prev.moves + 1,
        message: 'Ment az alapra! 🔥',
      }
    })
  }

  const handleAutoFoundation = () => {
    setGame((prev) => {
      if (!prev) return prev

      let changed = true
      let moves = 0
      let state = { ...prev, selected: null }

      while (changed) {
        changed = false

        const wasteTop = state.waste[state.waste.length - 1]
        if (wasteTop) {
          const foundationIndex = state.foundations.findIndex((pile) => canMoveToFoundation(wasteTop, pile))
          if (foundationIndex !== -1) {
            state = {
              ...state,
              waste: state.waste.slice(0, -1),
              foundations: state.foundations.map((pile, index) =>
                index === foundationIndex ? [...pile, wasteTop] : pile,
              ),
            }
            moves++
            changed = true
            continue
          }
        }

        for (let pileIndex = 0; pileIndex < state.tableau.length; pileIndex++) {
          const pile = state.tableau[pileIndex]
          const topCard = pile[pile.length - 1]
          if (!topCard || !topCard.faceUp) continue

          const foundationIndex = state.foundations.findIndex((foundationPile) =>
            canMoveToFoundation(topCard, foundationPile),
          )

          if (foundationIndex !== -1) {
            let tableau = state.tableau.map((p, index) =>
              index === pileIndex ? p.slice(0, -1) : p,
            )
            tableau = flipTopCard(tableau, pileIndex)

            state = {
              ...state,
              tableau,
              foundations: state.foundations.map((foundationPile, index) =>
                index === foundationIndex ? [...foundationPile, topCard] : foundationPile,
              ),
            }
            moves++
            changed = true
            break
          }
        }
      }

      if (moves === 0) {
        return { ...prev, selected: null, message: 'Most nincs automatikusan alapra rakható lap.' }
      }

      return {
        ...state,
        moves: prev.moves + moves,
        message: `${moves} lap automatikusan alapra ment.`,
      }
    })
  }

  const wasteTop = game?.waste[game.waste.length - 1]

  return (
    <main className="app">
      <section className="game-panel">
        <header className="top-bar">
          <div>
          </div>

          <div className="stats">
            <div>
              <span>Lépés</span>
              <strong>{game?.moves ?? 0}</strong>
            </div>
            <div>
              <span>Alap</span>
              <strong>{foundationCount}/52</strong>
            </div>
          </div>

          <div className="actions">
            <button onClick={handleAutoFoundation} disabled={!game || loading} type="button">
              Auto alapra
            </button>
            <button onClick={startNewGame} disabled={loading} type="button">
              Új játék
            </button>
          </div>
        </header>

        {loading && <div className="notice">Lapok keverése...</div>}
        {error && <div className="notice error">{error}</div>}

        {game && !loading && (
          <>
            <p className="message">{game.message}</p>

            <section className="board-top">
              <button className="pile stock" onClick={handleStockClick} type="button">
                {game.stock.length > 0 ? (
                  <>
                    <img src={CARD_BACK} alt="Húzópakli" draggable="false" />
                    <span>{game.stock.length}</span>
                  </>
                ) : (
                  <EmptyPile label="↻" />
                )}
              </button>

              <button className="pile waste" onClick={handleWasteClick} type="button">
                {wasteTop ? (
                  <Card
                    card={wasteTop}
                    selected={game.selected?.from === 'waste'}
                    onClick={handleWasteClick}
                  />
                ) : (
                  <EmptyPile label="Dobó" />
                )}
              </button>

              <div className="top-spacer" />

              <div className="foundations">
                {game.foundations.map((pile, index) => {
                  const topCard = pile[pile.length - 1]

                  return (
                    <button
                      className="pile foundation"
                      key={`foundation-${index}`}
                      onClick={() => handleFoundationClick(index)}
                      type="button"
                    >
                      {topCard ? (
                        <Card card={topCard} selected={false} />
                      ) : (
                        <EmptyPile label={['A♠', 'A♥', 'A♣', 'A♦'][index]} />
                      )}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="tableau">
              {game.tableau.map((pile, pileIndex) => (
                <button
                  className="tableau-pile"
                  key={`tableau-${pileIndex}`}
                  onClick={() => handleTableauPileClick(pileIndex)}
                  type="button"
                >
                  {pile.length === 0 && <EmptyPile label="K" />}

                  {pile.map((card, cardIndex) => (
                    <div
                      className="tableau-card"
                      key={card.id}
                      style={{ top: `${cardIndex * 28}px` }}
                    >
                      <Card
                        card={card}
                        selected={
                          game.selected?.from === 'tableau' &&
                          game.selected.pileIndex === pileIndex &&
                          game.selected.cardIndex === cardIndex
                        }
                        onClick={() => handleTableauCardClick(pileIndex, cardIndex)}
                      />
                    </div>
                  ))}
                </button>
              ))}
            </section>
          </>
        )}
      </section>

      {won && (
        <section className="win-screen">
          <div>
            <h2>Nyertél! 🎉</h2>
            <p>Ez elég király lett. Lépések száma: {game?.moves ?? 0}</p>
            <button onClick={startNewGame} type="button">Még egy kör</button>
          </div>
        </section>
      )}
    </main>
  )
}
