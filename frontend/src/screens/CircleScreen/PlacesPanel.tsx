import { useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '../../components/common/AppButton';
import { AppInput } from '../../components/common/AppInput';
import { AppText } from '../../components/common/AppText';
import { GlassSurface } from '../../components/common/GlassSurface';
import { Notice } from '../../components/feedback/Notice';
import { FilterChip } from '../../components/ui/FilterChip';
import { NeonPanel } from '../../components/ui/NeonPanel';
import { PanelHeading } from '../../components/ui/PanelHeading';
import { DEFAULT_PLACE_SIZE_M, MAX_CIRCLE_PLACES, PLACE_SIZES_M, membersAt } from '../../features/circles/services/circleRules';
import type { Circle, CirclePlace, NewCirclePlace } from '../../features/circles/types';
import { EmsError } from '../../features/ems/services/emsHttp';
import { useAppTheme } from '../../hooks/useAppTheme';
import { circleCopy as copy } from './CircleScreen.data';
import { BUTTON_HEIGHT, FIELD_HEIGHT, SMALL_BUTTON_HEIGHT, type createStyles } from './CircleScreen.styles';

/** A place being made. The screen holds it, because the map shows it too and a long press on the map moves it. */
export interface PlaceDraft {
  /** Where it is; null until a spot is chosen. */
  spot: { lat: number; lng: number } | null;
  /** How far it reaches from the spot, in metres. */
  radiusM: number;
}

export const emptyPlaceDraft: PlaceDraft = { spot: null, radiusM: DEFAULT_PLACE_SIZE_M };

interface PlacesPanelProps {
  circle: Circle;
  /** The place being made, or null while nobody is adding one. */
  draft: PlaceDraft | null;
  onDraftChange: (draft: PlaceDraft | null) => void;
  /** The map is on screen, so a spot can be chosen by pressing and holding it. */
  mapShown: boolean;
  addPlace: (circleId: string, place: NewCirclePlace) => Promise<unknown>;
  removePlace: (circleId: string, placeId: string) => Promise<unknown>;
  styles: ReturnType<typeof createStyles>;
}

/**
 * The Circle's saved places, such as Home and School, and adding one: choose the spot (press and hold the map, or
 * "where I am now"), give it a name and a size. Everyone in the Circle is told when someone who shares arrives at a
 * place or leaves it. Anyone adds a place; whoever saved it, or an owner, removes it.
 */
export function PlacesPanel({ circle, draft, onDraftChange, mapShown, addPlace, removePlace, styles }: PlacesPanelProps) {
  const theme = useAppTheme();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const places = circle.places ?? [];
  const me = circle.members.find((member) => member.you);
  const here = me?.location ?? null;

  const close = () => {
    onDraftChange(null);
    setName('');
    setError(null);
  };

  const save = async () => {
    if (!draft?.spot || !name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await addPlace(circle.id, { name: name.trim(), lat: draft.spot.lat, lng: draft.spot.lng, radiusM: draft.radiusM });
      close();
    } catch (failure) {
      setError(failure instanceof EmsError ? failure.message : copy.placeSaveFailed);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (place: CirclePlace) => {
    setRemoving(place.id);
    setError(null);
    try {
      await removePlace(circle.id, place.id);
    } catch (failure) {
      setError(failure instanceof EmsError ? failure.message : copy.placeRemoveFailed);
    } finally {
      setRemoving(null);
    }
  };

  const renderPlace = (place: CirclePlace) => {
    const inside = membersAt(place, circle.members, places);
    return (
      <GlassSurface
        key={place.id}
        radius={theme.borderRadius.sm}
        blurred={false}
        strokeColors={[theme.colors.cardStrokeFrom, theme.colors.featureStrokeTo]}
        fillOpacity={theme.glass.subtleFillOpacity}
        style={styles.item}
      >
        <View style={styles.itemRow}>
          <View style={styles.text}>
            <AppText variant="statValue">{place.name}</AppText>
            <AppText variant="tileCaption" color={theme.colors.textSupport}>
              {copy.placeDetail(place.radiusM, place.addedBy)}
            </AppText>
            {inside.length > 0 ? (
              <AppText variant="tileCaption" color={theme.colors.textSupport}>
                {copy.placeHere(inside)}
              </AppText>
            ) : null}
          </View>
          {place.removable ? (
            <AppButton
              title={copy.remove}
              variant="secondary"
              height={SMALL_BUTTON_HEIGHT}
              loading={removing === place.id}
              onPress={() => void remove(place)}
              accessibilityLabel={`${copy.placeRemove} ${place.name}`}
              style={styles.action}
            />
          ) : null}
        </View>
      </GlassSurface>
    );
  };

  const renderForm = (current: PlaceDraft) => (
    <>
      <AppText variant="bodyStrong">{copy.placeNewTitle}</AppText>
      <Notice tone={current.spot ? 'success' : 'info'}>
        {current.spot ? (mapShown ? copy.placeSpotChosen : copy.placeSpotChosenNoMap) : mapShown ? copy.placeSpotOnMap : copy.placeSpotNoMap}
      </Notice>
      {here ? (
        <View style={styles.row}>
          <AppButton
            title={copy.placeHereNow}
            variant="secondary"
            height={SMALL_BUTTON_HEIGHT}
            onPress={() => onDraftChange({ ...current, spot: { lat: here.lat, lng: here.lng } })}
            style={styles.action}
          />
        </View>
      ) : null}
      <AppInput label={copy.placeNameLabel} value={name} onChangeText={setName} placeholder={copy.placeNames[0].name} maxLength={40} height={FIELD_HEIGHT} />
      <View style={styles.chips}>
        {copy.placeNames.map((preset) => (
          <FilterChip
            key={preset.name}
            label={preset.name}
            iconSet="ionicons"
            iconName={preset.icon}
            selected={name.trim() === preset.name}
            onPress={() => setName(preset.name)}
            role="radio"
          />
        ))}
      </View>
      <AppText variant="tileCaption" color={theme.colors.textSupport}>
        {copy.placeSizeLabel}
      </AppText>
      <View style={styles.chips}>
        {PLACE_SIZES_M.map((metres) => (
          <FilterChip
            key={metres}
            label={copy.placeSize(metres)}
            iconSet="ionicons"
            iconName="ellipse-outline"
            selected={current.radiusM === metres}
            onPress={() => onDraftChange({ ...current, radiusM: metres })}
            role="radio"
          />
        ))}
      </View>
      <AppButton title={copy.placeSave} variant="gradient" height={BUTTON_HEIGHT} loading={saving} disabled={!current.spot || !name.trim()} onPress={() => void save()} />
      <AppButton title={copy.cancel} variant="secondary" height={SMALL_BUTTON_HEIGHT} disabled={saving} onPress={close} />
    </>
  );

  return (
    <NeonPanel style={styles.panel}>
      <PanelHeading title={copy.placesTitle} subtitle={circle.name} iconSet="ionicons" iconName="location-outline" divider />
      <AppText variant="bodySmall" color={theme.colors.textSupport}>
        {copy.placesBody}
      </AppText>
      {places.map(renderPlace)}
      {draft ? (
        renderForm(draft)
      ) : places.length >= MAX_CIRCLE_PLACES ? (
        <Notice tone="info">{copy.placesFull(MAX_CIRCLE_PLACES)}</Notice>
      ) : (
        <AppButton title={copy.placeAdd} variant="secondary" height={SMALL_BUTTON_HEIGHT} onPress={() => onDraftChange(emptyPlaceDraft)} />
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </NeonPanel>
  );
}
