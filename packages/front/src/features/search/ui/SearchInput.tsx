import { commonTypes } from '@vk-audiopad/common'
import { Icon16SearchOutline, Icon20Search } from '@vkontakte/icons'
import { Headline, Search } from '@vkontakte/vkui'
import { memo, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { atom, useAtom } from '@/shared/lib/atom'
import { usePageActive } from '@/shared/lib/page-activity'
import { onActiveTabChanged, openSearchPage } from '@/shared/model'
import { useSearchSuggestions } from '../model/use-search-suggestions'
import './SearchInput.css'

const autoFocusAtom = atom(false)
const valueAtom = atom('')
const emptySuggestions: readonly string[] = []

onActiveTabChanged((activeTab) => {
  if (activeTab.tab === commonTypes.ContentTab.SEARCH && activeTab.value.length > 0) {
    valueAtom.set(activeTab.value)
  }

  if (activeTab.tab !== commonTypes.ContentTab.SEARCH && activeTab.tab !== commonTypes.ContentTab.UNKNOWN) {
    autoFocusAtom.set(false)
    valueAtom.set('')
  }
})

export const SearchInput = memo(function SearchInput () {
  const active = usePageActive()
  const [autoFocus, setAutoFocus] = useAtom(autoFocusAtom, active)
  const [value, setValue] = useAtom(valueAtom, active)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeOption, setActiveOption] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  const [caretAtEnd, setCaretAtEnd] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const query = value.trim()
  const suggestions = useSearchSuggestions(active && showSuggestions && !composing && query.length >= 2 ? query : '', active) ?? emptySuggestions
  const expanded = suggestions.length > 0
  const activeIndex = activeOption == null ? -1 : suggestions.indexOf(activeOption)
  const activeId = activeIndex < 0 ? undefined : `${listId}-${activeIndex}`
  const firstSuggestion = suggestions[0]
  const completion = caretAtEnd && activeIndex < 0 && firstSuggestion?.toLowerCase().startsWith(value.toLowerCase())
    ? firstSuggestion.slice(value.length)
    : ''

  useEffect(() => {
    if (!active) return
    autoFocus ? inputRef.current?.focus() : inputRef.current?.blur()
  }, [active, autoFocus])

  useEffect(() => {
    if (activeId != null) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId])

  const closeSuggestions = () => {
    setShowSuggestions(false)
    setActiveOption(null)
  }

  const submit = (text: string) => {
    const nextQuery = text.trim()
    if (nextQuery.length === 0) return
    closeSuggestions()
    setValue(nextQuery)
    setAutoFocus(true)
    openSearchPage(nextQuery)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (composing || event.nativeEvent.isComposing) return

    if (event.key === 'Enter') {
      event.preventDefault()
      submit(suggestions[activeIndex] ?? value)
    } else if (event.key === 'Escape' && showSuggestions) {
      event.preventDefault()
      closeSuggestions()
    } else if (event.key === 'ArrowRight' && completion.length > 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault()
      setValue(value + completion)
      closeSuggestions()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!expanded) {
        if (event.key === 'ArrowDown' && query.length >= 2) setShowSuggestions(true)
        return
      }
      event.preventDefault()
      const last = suggestions.length - 1
      const next = event.key === 'ArrowDown'
        ? Math.min(activeIndex + 1, last)
        : activeIndex < 0 ? last : Math.max(activeIndex - 1, 0)
      setActiveOption(suggestions[next])
    } else if (event.key === 'Home' || event.key === 'End' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      setActiveOption(null)
    }
  }

  return (
    <div className='vkap_music_search'>
      <Search
        slotProps={{
          input: {
            role: 'combobox',
            'aria-label': 'Поиск музыки',
            'aria-autocomplete': 'both',
            'aria-expanded': expanded,
            'aria-controls': expanded ? listId : undefined,
            'aria-activedescendant': activeId,
            getRootRef: inputRef,
            onKeyDown,
            onSelect: ({ currentTarget }) => {
              setCaretAtEnd(currentTarget.selectionStart === currentTarget.value.length && currentTarget.selectionStart === currentTarget.selectionEnd)
            },
            onCompositionStart: () => { setComposing(true) },
            onCompositionEnd: () => { setComposing(false) }
          }
        }}
        before={(
          <>
            <Icon16SearchOutline aria-hidden='true' />
            {completion.length > 0 && (
              <Headline Component='span' level='1' weight='3' className='vkap_music_search_completion' aria-hidden='true'>
                <span>{value}</span>{completion}
              </Headline>
            )}
          </>
        )}
        value={value}
        placeholder='Поиск музыки'
        enterKeyHint='search'
        onFindButtonClick={() => { submit(value) }}
        onBlur={() => {
          closeSuggestions()
          if (active) setAutoFocus(false)
        }}
        onChange={({ currentTarget }) => {
          setAutoFocus(true)
          setValue(currentTarget.value)
          setCaretAtEnd(currentTarget.selectionStart === currentTarget.value.length)
          setActiveOption(null)
          setShowSuggestions(currentTarget.value.length > 0)
        }}
        noPadding
      />
      {expanded && (
        <ul className='vkap_music_search_suggestions' id={listId} role='listbox' aria-label='Подсказки поиска'>
          {suggestions.map((suggestion, index) => (
            <li
              id={`${listId}-${index}`}
              key={suggestion}
              role='option'
              aria-selected={index === activeIndex}
              onMouseDown={event => { event.preventDefault() }}
              onClick={() => { submit(suggestion) }}
            >
              <Icon20Search aria-hidden='true' />
              <span>{suggestion}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
})
