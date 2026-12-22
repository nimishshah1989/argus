import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Row } from '../../../ui/v2/row.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import type { PrintedPageModel } from './page-model.js';

/** A printed page shows its first four figures; the rest sit behind "Show detail", two to a row. */
export const FIRST_FIGURES = 4;

export function MoreFigures({ figures }: { figures: PrintedPageModel['figures'] }) {
  if (figures.length <= FIRST_FIGURES) return undefined;
  return (
    <ShowDetail>
      <Row cols={2}>
        {figures.slice(FIRST_FIGURES).map((f) => (
          <FigureTile key={f.id} figure={f} />
        ))}
      </Row>
    </ShowDetail>
  );
}

/** The first four figures in a row, the rest behind "Show detail" four to a row (Energy, Fix Finder). */
export function FigureRows({
  figures,
  cols,
}: {
  figures: PrintedPageModel['figures'];
  cols: 3 | 4;
}) {
  return (
    <>
      <Row cols={cols}>
        {figures.slice(0, FIRST_FIGURES).map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </Row>
      {figures.length > FIRST_FIGURES ? (
        <ShowDetail>
          <Row cols={4}>
            {figures.slice(FIRST_FIGURES).map((figure) => (
              <FigureTile key={figure.id} figure={figure} />
            ))}
          </Row>
        </ShowDetail>
      ) : null}
    </>
  );
}
