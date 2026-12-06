/* An appliance family (src/appliances/<family>.*): the cards of the catalog's `renderer: 'appliance'` profiles. Unlike a module (one per house)
 * a family draws one card PER INSTANCE: three TVs are three cards, each reading and driving only the entities bound to it (`view.instance.bindings`,
 * `view.instance.deviceId`). Two files per family, so that the model stays free of the UI:
 *  - `<family>.profiles.ts` — pure: its catalog profiles (by make and model) and the second line of its tile;
 *  - `<family>.tsx`         — its sheet (the card a tap opens).
 * Words: src/i18n/words-<family>.ts, ru = ro = en by keys. */
import type { ComponentType } from 'preact';
import type { Profile, ProfileInstance, InstanceView } from '../model/card-catalog.ts';
import type { Registry } from '../model/registry.ts';
import type { Host } from '../runtime/host.ts';
import type { T } from '../i18n/index.ts';
import type { Lang } from '../ui/format.ts';
import type { Runner } from '../ui/sheet.tsx';
/** Pure part of a family. */
export interface ApplianceFamily {
  id: string;
  /** one profile per make and model, every one with `renderer: 'appliance'` and `card: <id>` */
  profiles: Profile[];
  /** the second line of the card's tile («Идёт стирка · 42 мин», «Нетфликс · 34 %»); null: the generic state of its main field */
  tileLine?(registry: Registry, instance: ProfileInstance, t: T, lang: Lang): string | null;
  /** the same line in its short form, said when the full one does not fit the tile («1 нояб.» for «Взвешивание · 1 нояб.», HOME-21) */
  tileShort?(registry: Registry, instance: ProfileInstance, t: T, lang: Lang): string | null;
  /** a fault of the appliance that needs a person, for the house's status strip («NAS сообщает о сбое»); null when there is none */
  alert?(registry: Registry, instance: ProfileInstance, t: T, lang: Lang): string | null;
  /** true: the card itself says its machine does not answer, though its anchor entity still reads — the tile is drawn «Нет связи» (grey) */
  tileSilent?(registry: Registry, instance: ProfileInstance): boolean;
}
export interface ApplianceSheetProps {
  view: InstanceView; registry: Registry; host: Host; t: T; lang: Lang; runner: Runner;
  onClose: () => void; room?: string; /** a tablet or a phone on its side: two columns */ wide: boolean;
}
/** A family's own tile (optional): the card on Home, in its room and on a page, in the heating tile's footprint — two by two, the whole row on a phone. */
export interface ApplianceTileProps {
  view: InstanceView; registry: Registry; host: Host; t: T; lang: Lang;
  /** a tap anywhere but its buttons: the family's page when it has one and it is shown, else its sheet */ onOpen: () => void;
  /** the catalog's preview: drawn, never pressed */ inert?: boolean;
}
/** A family's own page (optional): a section of the menu, shown while the house has a complete card of the family. */
export interface AppliancePageProps {
  /** every complete card of the family, and the one shown */ views: InstanceView[]; view: InstanceView; onPick: (id: string) => void;
  registry: Registry; host: Host; t: T; lang: Lang; wide: boolean;
  /** the page's own switch (a tab), kept in the address */ tab: string | null; onTab: (tab: string) => void;
  /** «Настроить карточку», for the administrator */ onEdit?: () => void;
}
/** UI part of a family. */
export interface ApplianceUi {
  id: string; Sheet: ComponentType<ApplianceSheetProps>;
  /** its own tile in place of the generic one, and the cells it takes when it first appears */ Tile?: ComponentType<ApplianceTileProps>; tileSpan?: { w: number; h: number };
  /** its own page and the section of the menu that opens it (model/kinds.ts SECTIONS) */ Page?: ComponentType<AppliancePageProps>; section?: string;
}
