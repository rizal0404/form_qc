-- Migration: Seed XRD parameter templates
-- Description: Add XRD analysis parameters to parameter_templates table

-- Seed XRD parameter templates for clinker composite analysis
INSERT INTO public.parameter_templates (name, code, unit, main_category, category, is_calculated)
VALUES 
    ('Alite-M3', 'Alite_M3', '%', 'QC', 'XRD', false),
    ('Alite-M1', 'Alite_M1', '%', 'QC', 'XRD', false),
    ('C2S-Beta', 'C2S_Beta', '%', 'QC', 'XRD', false),
    ('C2S-Alpha', 'C2S_Alpha', '%', 'QC', 'XRD', false),
    ('C2S-Gamma', 'C2S_Gamma', '%', 'QC', 'XRD', false),
    ('C4AF-Ferrite', 'C4AF_Ferrite', '%', 'QC', 'XRD', false),
    ('C3A-Cubic', 'C3A_Cubic', '%', 'QC', 'XRD', false),
    ('C3A-Ortho', 'C3A_Ortho', '%', 'QC', 'XRD', false),
    ('FCaO (XRD)', 'FCaO_XRD', '%', 'QC', 'XRD', false),
    ('Portlandite Ca(OH)', 'Portlandite', '%', 'QC', 'XRD', false),
    ('Periclase-Mg', 'Periclase_Mg', '%', 'QC', 'XRD', false),
    ('Arcanite-K2SO4', 'Arcanite_K2SO4', '%', 'QC', 'XRD', false),
    ('Thenardite', 'Thenardite', '%', 'QC', 'XRD', false),
    ('Aphthitalite', 'Aphthitalite', '%', 'QC', 'XRD', false),
    ('Calciolangbeinite', 'Calciolangbeinite', '%', 'QC', 'XRD', false),
    ('Spurrite-Ca5', 'Spurrite_Ca5', '%', 'QC', 'XRD', false)
ON CONFLICT (code) DO NOTHING;

-- Add comment
COMMENT ON TABLE public.parameter_templates IS 'Library of reusable parameter templates including XRF, XRD, and other analysis methods';
