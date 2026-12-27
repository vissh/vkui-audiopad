import { Icon28MusicOutline, Icon28UserOutline } from '@vkontakte/icons'
import { Avatar, SimpleCell, Tappable } from '@vkontakte/vkui'
import { useState, type ReactNode } from 'react'
import { useNearbyImage } from '../../lib/use-nearby-image'
import { type CatalogLinkItem } from '../../types'
import { HorizontalScroll } from '../horizontal-scroll'
import './CatalogTiles.css'

const CatalogImage = ({ item, bannerIndex }: { item: CatalogLinkItem, bannerIndex?: number }) => {
  const [failed, setFailed] = useState<string>()
  const first = bannerIndex === 0
  const { ref, ready } = useNearbyImage(bannerIndex != null && bannerIndex < 2)
  const originalFailed = failed === item.image
  const candidates = ready && bannerIndex != null && !originalFailed && failed !== item.bannerSrcSet ? item.bannerSrcSet : undefined
  // A 316 × 174 cover crops the sides of a 2:1 banner. Size for its full width.
  return (
    <img
      ref={ref}
      alt=''
      loading={first ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : undefined}
      sizes={candidates && '350px'}
      srcSet={candidates}
      src={ready ? item.image : undefined}
      hidden={originalFailed}
      onError={() => { setFailed(candidates ?? item.image) }}
    />
  )
}

const CatalogAvatar = ({ item, mix = false }: { item: CatalogLinkItem, mix?: boolean }) => {
  const [failed, setFailed] = useState<string>()
  const candidates = failed === item.avatarSrcSet ? undefined : item.avatarSrcSet
  const size = mix ? 137 : 48
  return (
    <Avatar
      size={size}
      className={mix ? 'vkap_catalog_mix_avatar' : undefined}
      src={mix ? item.foregroundImage : item.image || undefined}
      srcSet={candidates}
      sizes={candidates && `${size}px`}
      onError={candidates ? () => { setFailed(candidates) } : undefined}
      loading='lazy'
      alt=''
      fallbackIcon={mix ? undefined : <Icon28UserOutline />}
    />
  )
}

export const CatalogTiles = ({ items, layout, onSelect, renderAction, expanded = false }: { items: CatalogLinkItem[], expanded?: boolean, layout: 'categories' | 'banners' | 'friends' | 'mixes' | 'artists', onSelect: (item: CatalogLinkItem) => void, renderAction?: (item: CatalogLinkItem) => ReactNode }) => {
  if (layout === 'friends' || layout === 'artists') {
    const people = items.map(item => (
      <SimpleCell
        key={item.id}
        className={`vkap_person_cell${layout === 'friends' ? ' vkap_friend_cell' : ''}`}
        before={<CatalogAvatar item={item} />}
        subtitle={item.subtitle}
        onClick={() => { onSelect(item) }}
      >
        {item.title}
      </SimpleCell>
    ))
    return expanded
      ? <div className='vkap_friend_grid'>{people}</div>
      : <HorizontalScroll><div className={layout === 'friends' ? 'vkap_friend_rail' : 'vkap_artist_rail'}>{people}</div></HorizontalScroll>
  }
  if (layout === 'banners') {
    return (
      <HorizontalScroll>
        <div className='vkap_catalog_tiles vkap_catalog_tiles_banners'>
          {items.map((item, index) => (
            <Tappable key={item.id} Component='button' type='button' className='vkap_catalog_banner' onClick={() => { onSelect(item) }}>
              {item.image ? <CatalogImage item={item} bannerIndex={index} /> : <span className='vkap_catalog_banner_placeholder'><Icon28MusicOutline /></span>}
              <span className='vkap_catalog_banner_label'>{item.title}{item.subtitle && <small>{item.subtitle}</small>}</span>
            </Tappable>
          ))}
        </div>
      </HorizontalScroll>
    )
  }
  return (
    <HorizontalScroll>
      <div className={`vkap_catalog_tiles vkap_catalog_tiles_${layout}`}>
        {items.map(item => (
          <div key={item.id} className={`vkap_catalog_tile ${item.foreground && layout !== 'mixes' ? 'vkap_catalog_tile_foreground' : ''}`} style={item.colors.length > 0 ? { background: item.colors.length > 1 ? `linear-gradient(135deg, ${item.colors.join(', ')})` : item.colors[0] } : undefined}>
            {item.image.length > 0 ? <CatalogImage item={item} /> : <Icon28MusicOutline className='vkap_catalog_tile_icon' />}
            {layout === 'mixes' && item.foregroundImage && <CatalogAvatar item={item} mix />}
            <span className='vkap_catalog_tile_shade' />
            {item.mixId != null
              ? renderAction?.(item)
              : <Tappable
                  Component='button'
                  type='button'
                  className='vkap_catalog_tile_open'
                  onClick={() => { onSelect(item) }}
                >
                  <span className='vkap_catalog_tile_label'><span>{item.title}</span>{item.subtitle.length > 0 && <small>{item.subtitle}</small>}</span>
                </Tappable>}
            {item.mixId == null && renderAction?.(item)}
          </div>
        ))}
      </div>
    </HorizontalScroll>
  )
}
