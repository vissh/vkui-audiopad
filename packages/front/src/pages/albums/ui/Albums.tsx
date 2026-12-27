import { Group, Spacing, Spinner } from '@vkontakte/vkui'
import { type FC } from 'react'
import { AlbumList } from '@/widgets/album-list'
import { CatalogGallery } from '@/widgets/catalog-gallery'
import { Navigation } from '@/widgets/navigation'
import { isAlbumsCatalogBlock } from '@/shared/lib/catalog-block'
import { useProgressiveCount } from '@/shared/lib/use-progressive-count'
import { InfinityContent } from '@/shared/ui/infinity-content'
import { useAlbumsData, useLoadMoreAlbumsDataMutation } from '../model/hooks'

interface AlbumsProps {
  title?: string
  userId: string
  showAllLink: string
}

export const Albums: FC<AlbumsProps> = ({ userId, showAllLink, title }) => {
  const { data: fetchResult, isPending, error } = useAlbumsData(userId, showAllLink)
  const loadMoreMutation = useLoadMoreAlbumsDataMutation()

  const [firstBlock, ...otherBlocks] = fetchResult?.blocks ?? [null, null, null]
  const albums = isAlbumsCatalogBlock(firstBlock) && otherBlocks.length === 0 ? firstBlock.albums : null
  const scope = JSON.stringify([userId, 'albums', showAllLink])
  const count = useProgressiveCount(albums?.length ?? 0, true, scope, { initial: 24, size: 128, immediate: 100, continueOnFrame: true })
  const rendering = albums != null && count < albums.length

  return (
    <InfinityContent
      display={true}
      hasMore={!rendering && (fetchResult?.nextFrom ?? '').length > 0}
      paginationScope={scope}
      pageKey={fetchResult?.nextFrom ?? ''}
      loadMoreMutation={loadMoreMutation}
      loadMoreArgs={fetchResult == null ? undefined : { userId, showAllLink, nextFrom: fetchResult.nextFrom, sectionId: fetchResult.sectionId, tokenCatalog: fetchResult.tokenCatalog }}
      error={error}
    >
      <Group>
        <Navigation />

        {isPending || albums != null
          ? <>
              <Spacing />
              <AlbumList
                isPending={isPending}
                userId={userId}
                albums={rendering ? albums.slice(0, count) : albums}
              />
              {rendering && <Spinner aria-label='Загрузка альбомов' />}
            </>
          : <CatalogGallery
              expanded
              hideTitle={firstBlock?.dataType === 'tracks' && firstBlock.playlist.title === title}
              mode='plain'
              isPending={isPending}
              loadingBlock='albums'
              userId={userId}
              catalogBlock={firstBlock}
            />}
      </Group>

      {otherBlocks.map((catalogBlock) => (
        <CatalogGallery
          key={catalogBlock?.blockId}
          mode='card'
          isPending={isPending}
          loadingBlock='albums'
          userId={userId}
          catalogBlock={catalogBlock}
        />
      ))}
    </InfinityContent>
  )
}
