import type {
  Plant,
  ProductionUnit,
  SampleDefinition,
  SubUnit,
} from '../../../types';

export const UNKNOWN_CEMENT_EVALUATION_PLANT_KEY = '__unknown_plant__';

export interface CementEvaluationProductOption {
  sampleId: string;
  sampleName: string;
  plantId: string | null;
  plantKey: string;
  plantName: string;
  accessible: boolean;
}

export interface BuildCementEvaluationProductOptionsInput {
  plants: Plant[];
  units: ProductionUnit[];
  subUnits: SubUnit[];
  samples: SampleDefinition[];
  canAccessPlant: (plantId: string) => boolean;
}

const CEMENT_NAME_PATTERN = /\b(?:cement|semen)\b/i;
const CEMENT_MILL_SAMPLE_PATTERN = /^\s*CM\s*\d/i;
const CEMENT_PRODUCT_NAME_PATTERN = /\b(?:OPC|PCC|PPC)\b/i;

export const isCementEvaluationProduct = (
  sample: Pick<
    SampleDefinition,
    'name' | 'category' | 'product_type' | 'is_active'
  >,
): boolean => {
  if (sample.is_active === false) return false;

  return (
    CEMENT_NAME_PATTERN.test(sample.name) ||
    CEMENT_MILL_SAMPLE_PATTERN.test(sample.name) ||
    CEMENT_PRODUCT_NAME_PATTERN.test(sample.name)
  );
};

export const buildCementEvaluationProductOptions = ({
  plants,
  units,
  subUnits,
  samples,
  canAccessPlant,
}: BuildCementEvaluationProductOptionsInput): CementEvaluationProductOption[] => {
  const unitById = new Map(units.map(unit => [unit.id, unit]));
  const subUnitById = new Map(subUnits.map(subUnit => [subUnit.id, subUnit]));
  const plantById = new Map(plants.map(plant => [plant.id, plant]));

  return samples
    .filter(isCementEvaluationProduct)
    .map(sample => {
      const subUnit = subUnitById.get(sample.sub_unit_id);
      const unit = subUnit ? unitById.get(subUnit.unit_id) : undefined;
      const plant = unit ? plantById.get(unit.plant_id) : undefined;

      return {
        sampleId: sample.id,
        sampleName: sample.name,
        plantId: plant?.id ?? null,
        plantKey: plant?.id ?? UNKNOWN_CEMENT_EVALUATION_PLANT_KEY,
        plantName: plant?.name ?? 'Plant tidak diketahui',
        accessible: plant ? canAccessPlant(plant.id) : true,
      };
    })
    .sort((left, right) => {
      const plantOrder = left.plantName.localeCompare(right.plantName, 'id', {
        numeric: true,
        sensitivity: 'base',
      });
      return (
        plantOrder ||
        left.sampleName.localeCompare(right.sampleName, 'id', {
          numeric: true,
          sensitivity: 'base',
        })
      );
    });
};
