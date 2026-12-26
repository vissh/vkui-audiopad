'use strict'

document.documentElement.classList.add('enhanced')

const menu = document.querySelector('.menu')
const navigation = document.querySelector('nav')
const header = document.querySelector('.masthead')
const sections = [...navigation.querySelectorAll('a')].map(link => ({
  link,
  target: document.querySelector(link.hash)
}))
let activeLink

function updateNavigation () {
  const guide = window.innerHeight * 0.35
  const section = sections.find(({ target }) => {
    const rect = target.getBoundingClientRect()
    return rect.top <= guide && rect.bottom > guide
  })
  if (activeLink === section?.link) return
  activeLink?.removeAttribute('aria-current')
  activeLink = section?.link
  activeLink?.setAttribute('aria-current', 'location')
}

function setMenu (open) {
  menu.setAttribute('aria-expanded', String(open))
  navigation.classList.toggle('open', open)
}

menu.addEventListener('click', () => {
  const open = !navigation.classList.contains('open')
  setMenu(open)
  if (open) navigation.querySelector('a').focus({ preventScroll: true })
})
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) setMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navigation.classList.contains('open')) {
    setMenu(false)
    menu.focus()
  }
})

function setupGallery () {
  const gallery = document.querySelector('.gallery')
  const pin = gallery.querySelector('.gallery-pin')
  const list = gallery.querySelector('.tracklist')
  const choices = [...list.querySelectorAll('a')]
  const last = choices.length - 1
  const shot = gallery.querySelector('.shot')
  const preview = shot.querySelector('img')
  const homeSources = preview.srcset
  const viewer = gallery.querySelector('dialog')
  const large = viewer.querySelector('img')
  const caption = gallery.querySelector('.gallery-caption')
  const count = gallery.querySelector('.count')
  const announcement = gallery.querySelector('[role="status"]')
  const motion = matchMedia('(prefers-reduced-motion: no-preference)')
  const warmed = new Set()
  let index = -1
  let distance = 0
  let frame = 0
  let navigating = false
  let endTimer
  let topInset = 0
  let previousY = window.scrollY
  let edgeDirection = 0
  let bypassed = false

  function warm (i) {
    if (!choices[i] || warmed.has(i) || navigator.connection?.saveData) return
    warmed.add(i)
    const image = new Image()
    image.fetchPriority = 'low'
    image.src = choices[i].href
  }

  function changeImage (current, direction) {
    const previous = preview.currentSrc
    preview.alt = current.dataset.alt
    if (preview.src === current.href) return
    // Start the transition when the new frame is available, even on a slow connection.
    preview.onload = () => {
      preview.onload = null
      if (!motion.matches || viewer.open || !previous || previous === preview.currentSrc) return
      preview.getAnimations().forEach(animation => animation.cancel())
      preview.parentElement.style.backgroundImage = 'url("' + previous + '")'
      const transition = preview.animate([
        { opacity: 0, transform: 'translateY(' + direction * 5 + '%)' },
        { opacity: 1, transform: 'none' }
      ], { duration: 300, easing: 'cubic-bezier(.2,.7,.3,1)' })
      transition.onfinish = () => preview.parentElement.style.removeProperty('background-image')
    }
    preview.src = current.href
    preview.srcset = index ? '' : homeSources
  }

  function display (next, manual = false) {
    const current = choices[next]
    const title = current.lastElementChild.textContent
    if (viewer.open) {
      large.src = current.href
      large.alt = current.dataset.alt
      viewer.querySelector('strong').textContent = title
    }
    if (next === index) return
    const previous = index
    index = next
    choices[previous]?.removeAttribute('aria-current')
    current.setAttribute('aria-current', 'true')
    if (list.scrollWidth > list.clientWidth) {
      const left = current.getBoundingClientRect().left - list.getBoundingClientRect().left
      list.scrollBy({
        left: left - (list.clientWidth - current.offsetWidth) / 2,
        behavior: motion.matches && previous !== -1 ? 'smooth' : 'instant'
      })
    }

    const number = String(index + 1).padStart(2, '0') + ' / ' + String(choices.length).padStart(2, '0')
    count.textContent = number
    caption.textContent = current.dataset.caption
    gallery.style.setProperty('--current', index)
    if (manual && !viewer.open) announcement.textContent = title + ', ' + number + '. ' + caption.textContent

    shot.href = current.href
    shot.setAttribute('aria-label', 'Увеличить скриншот «' + title + '»')
    const direction = Math.sign(index - previous)
    changeImage(current, direction)
    if (previous !== -1) warm(index + direction)
    if (index === 0) gallery.style.removeProperty('--backdrop')
    else gallery.style.setProperty('--backdrop', 'url("' + current.href + '")')
  }

  // Only a vertical wheel gesture in the margins can bypass the sticky range.
  // Moving the pointer alone must not change the frame or the scroll position.
  window.addEventListener('wheel', event => {
    edgeDirection = 0
    if (!distance || viewer.open || event.ctrlKey || event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
    if (navigating) {
      clearTimeout(endTimer)
      navigating = false
    }
    const rect = gallery.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right) {
      edgeDirection = Math.sign(event.deltaY)
    }
  }, { passive: true })

  function follow () {
    frame = 0
    const delta = window.scrollY - previousY
    previousY = window.scrollY
    const edge = edgeDirection && edgeDirection === Math.sign(delta)
    edgeDirection = 0
    updateNavigation()
    if (!distance || viewer.open || navigating) return
    const travelled = Math.round(topInset - gallery.getBoundingClientRect().top - gallery.clientTop)
    const from = travelled - delta
    // Keep the wheel's native displacement and skip only the invisible spacer.
    // The same screenshot remains on screen as the section leaves either way.
    const crosses = delta > 0
      ? from < distance && travelled > 0
      : from > 0 && travelled < distance
    if (edge && crosses) {
      const skip = delta > 0 ? distance - Math.max(0, from) : -Math.min(distance, from)
      bypassed = true
      window.scrollBy({ top: skip, behavior: 'instant' })
      previousY = window.scrollY
      return
    }
    if (bypassed && (travelled <= 0 || travelled >= distance)) return
    bypassed = false
    const position = Math.max(0, Math.min(1, travelled / distance))
    display(Math.round(position * last))
  }

  function schedule () {
    if (!frame) frame = requestAnimationFrame(follow)
  }

  function measure () {
    topInset = getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0
    const fits = motion.matches && pin.offsetHeight + topInset <= window.innerHeight + 1
    gallery.classList.toggle('pinned', fits)
    distance = fits ? gallery.clientHeight - pin.offsetHeight : 0
    schedule()
  }

  // The scene stays put when selecting directly. Resume native scrolling at that frame.
  function select (next) {
    bypassed = false
    edgeDirection = 0
    display((next + choices.length) % choices.length, true)
    if (!distance) return
    const top = gallery.getBoundingClientRect().top + gallery.clientTop - topInset
    const visible = top <= 2 && top >= -distance - 2
    if (!visible) pauseFollow()
    window.scrollBy({ top: top + distance * index / last, behavior: visible ? 'instant' : 'smooth' })
  }

  function pauseFollow () {
    edgeDirection = 0
    bypassed = false
    navigating = true
    clearTimeout(endTimer)
    endTimer = setTimeout(() => {
      navigating = false
      schedule()
    }, 160)
  }

  // Do not flash intermediate screenshots during a smooth jump to another section.
  document.addEventListener('click', event => {
    if (distance && event.target.closest('a[href^="#"]')) pauseFollow()
  })
  window.addEventListener('scroll', () => {
    if (navigating) pauseFollow()
    schedule()
  }, { passive: true })

  choices.forEach((link, i) => {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      select(i)
    })
  })

  gallery.querySelectorAll('.previous').forEach(button => button.addEventListener('click', () => select(index - 1)))
  gallery.querySelectorAll('.next').forEach(button => button.addEventListener('click', () => select(index + 1)))
  gallery.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    select(index + (event.key === 'ArrowRight' ? 1 : -1))
    if (list.contains(event.target)) choices[index].focus({ preventScroll: true })
  })

  for (const image of [shot, large]) {
    let start
    image.addEventListener('touchstart', event => {
      start = event.touches.length === 1 ? event.touches[0] : null
    }, { passive: true })
    image.addEventListener('touchend', event => {
      if (!start) return
      const dx = event.changedTouches[0].clientX - start.clientX
      const dy = event.changedTouches[0].clientY - start.clientY
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) select(index + (dx < 0 ? 1 : -1))
    })
  }

  if (viewer.showModal) {
    shot.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      viewer.showModal()
      display(index)
    })
    viewer.addEventListener('close', schedule)
  }

  gallery.querySelector('.gallery-controls').hidden = false
  gallery.querySelector('.gallery-foot').hidden = false
  gallery.style.setProperty('--total', choices.length)
  display(0)
  measure()
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return
    warm(1)
    observer.disconnect()
  }, { threshold: 0.3 }).observe(pin)
  new ResizeObserver(() => requestAnimationFrame(measure)).observe(pin)
  motion.addEventListener('change', measure)
  window.addEventListener('resize', measure)
}

function setupDemo () {
  const audio = document.querySelector('audio')
  const buttons = document.querySelectorAll('.play')
  const demo = document.querySelector('.demo')
  const compact = header.querySelector('.compact')
  const seek = document.querySelector('.seek input')
  const timer = document.querySelector('.timer')
  const error = document.querySelector('.player-error')
  const portrait = document.querySelector('.portrait')
  const bars = portrait.querySelectorAll('.beat rect')
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const mixer = document.querySelector('.mixer')
  const presets = document.querySelector('#preset')
  const frequencies = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
  // Curves and filter types from the extension's common and offscreen equalizers.
  const gains = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bass: [6, 5, 4, 2, 0, 0, -1, -1, 0, 0],
    bass_reduce: [-6, -5, -4, -2, 0, 0, 0, 0, 0, 0],
    bright: [-1, -1, 0, 0, 0, 0, 2, 3, 4, 5],
    soft: [1, 1, 0, 0, -1, -1, -2, -3, -4, -5],
    vocal: [-3, -2, -1, 0, 2, 4, 3, 2, 0, -1],
    speech: [-5, -4, -3, -2, 1, 3, 3, 2, 0, -2],
    pop: [1, 1, 2, 2, 3, 3, 2, 1, 0, 0],
    rock: [4, 4, 3, 1, -1, -2, 0, 2, 3, 4],
    electronic: [5, 5, 4, 2, 0, -1, 1, 2, 3, 4],
    jazz: [2, 2, 1, 1, 0, 0, 1, 2, 3, 3],
    classical: [2, 2, 1, 1, 0, -1, 0, 1, 2, 2]
  }
  let context
  let analyser
  let frame
  const spectrum = new Uint8Array(128)
  const samples = [20, 10, 4, 1, 7]
  let inView = true
  let controlsVisible = true
  let filters = []
  let sliders = []

  function setBand (slider, index, value) {
    slider.value = value
    slider.style.setProperty('--level', ((value + 12) / 24) * 100 + '%')
    slider.previousElementSibling.textContent = value > 0 ? '+' + value : value
    slider.setAttribute('aria-valuetext', value + ' дБ')
    filters[index]?.gain.setTargetAtTime(value, context.currentTime, 0.02)
  }

  function apply (preset) {
    presets.value = preset
    sliders.forEach((slider, index) => setBand(slider, index, gains[preset][index]))
  }

  function createBand (frequency, index) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'range'
    input.min = -12
    input.max = 12
    input.setAttribute('aria-label', frequency + ' Гц')
    input.setAttribute('aria-orientation', 'vertical')
    input.style.setProperty('--tint', 'hsl(' + (212 + index * 9) + ' 100% 69%)')
    input.addEventListener('input', () => {
      presets.value = 'custom'
      setBand(input, index, input.valueAsNumber)
    })
    const caption = frequency >= 1000 ? frequency / 1000 + 'k' : frequency
    label.append(document.createElement('span'), input, String(caption))
    mixer.querySelector('.bands').append(label)
    return input
  }

  function connect () {
    context = new AudioContext()
    const source = context.createMediaElementSource(audio)
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -4
    limiter.knee.value = 4
    limiter.ratio.value = 12
    filters = sliders.map((slider, i) => {
      const filter = context.createBiquadFilter()
      filter.type = i === 0 ? 'lowshelf' : i === sliders.length - 1 ? 'highshelf' : 'peaking'
      filter.frequency.value = Math.min(frequencies[i], context.sampleRate * 0.45)
      filter.gain.value = slider.valueAsNumber
      return filter
    })
    filters.reduce((source, node) => source.connect(node), source).connect(limiter).connect(context.destination)
    analyser = context.createAnalyser()
    analyser.fftSize = spectrum.length * 2
    analyser.smoothingTimeConstant = 0.7
    limiter.connect(analyser)
  }

  function meter () {
    if (audio.paused || reduceMotion.matches || !inView) return
    analyser.getByteFrequencyData(spectrum)
    portrait.style.setProperty('--pulse', (spectrum[1] / 255) ** 4)
    bars.forEach((bar, i) => {
      const level = spectrum[samples[i]] / 255
      bar.style.transform = 'scaleY(' + (0.5 + level ** 2 * (i === 3 ? 0.86 : 1.85)) + ')'
    })
    frame = requestAnimationFrame(meter)
  }

  function syncCompact () {
    const hide = controlsVisible || audio.ended || (audio.paused && !audio.played.length)
    if (hide && document.activeElement === compact) header.querySelector('.brand').focus({ preventScroll: true })
    compact.hidden = hide
  }

  function syncPlayback () {
    const playing = !audio.paused && !audio.ended
    syncCompact()
    document.body.classList.toggle('playing', playing)
    cancelAnimationFrame(frame)
    if (analyser && playing && !reduceMotion.matches && inView) meter()
    else {
      portrait.style.removeProperty('--pulse')
      bars.forEach(bar => bar.style.removeProperty('transform'))
    }
    const label = playing ? 'Приостановить демотрек Neon Drive' : 'Слушать демотрек Neon Drive'
    for (const button of buttons) button.setAttribute('aria-label', label)
  }

  async function toggle () {
    if (!audio.paused) {
      audio.pause()
      return
    }
    error.textContent = ''
    try {
      if (sliders.length && !context) connect()
      if (context?.state === 'suspended') await context.resume()
      await audio.play()
    } catch (failure) {
      if (failure.name !== 'AbortError') error.textContent = 'Не удалось включить демотрек. Попробуйте ещё раз'
    }
  }

  function updateTime () {
    const position = audio.ended ? 0 : audio.currentTime
    const remaining = Math.max(0, Number(seek.max) - position)
    seek.value = position
    seek.setAttribute('aria-valuetext', Math.floor(position) + ' из 32 секунд')
    const percent = remaining / Number(seek.max) * 100 + '%'
    seek.parentElement.style.setProperty('--remaining', percent)
    compact.style.setProperty('--remaining', percent)
    timer.textContent = '0:' + String(Math.ceil(remaining)).padStart(2, '0')
  }

  // Browsers mute Web Audio when a sibling file:// URL has an opaque origin.
  if (window.AudioContext && (location.protocol !== 'file:' || audio.src.startsWith('data:'))) {
    sliders = frequencies.map(createBand)
    apply('flat')
    presets.addEventListener('change', () => apply(presets.value))
    mixer.querySelector('.reset').addEventListener('click', () => apply('flat'))
    mixer.hidden = false
    document.querySelector('.eq-fallback').hidden = true
    document.querySelector('.listen').hidden = false
  } else {
    document.querySelector('.eq-fallback').classList.add('static')
    document.querySelector('.tune').setAttribute('aria-label', 'Посмотреть настройки эквалайзера')
  }

  for (const button of buttons) button.addEventListener('click', toggle)
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting
    if (!audio.paused) syncPlayback()
  }).observe(portrait)
  new IntersectionObserver(([entry]) => {
    controlsVisible = entry.intersectionRatio >= 0.5
    syncCompact()
  }, { threshold: 0.5 }).observe(demo)
  for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, syncPlayback)
  audio.addEventListener('timeupdate', updateTime)
  reduceMotion.addEventListener('change', syncPlayback)
  seek.addEventListener('input', () => {
    audio.currentTime = seek.valueAsNumber
    updateTime()
  })
  audio.hidden = true
  demo.hidden = false
}

setupGallery()
setupDemo()
