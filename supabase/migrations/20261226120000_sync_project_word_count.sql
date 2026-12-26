-- Synchronisation automatique de projects.word_count depuis chapters
-- Corrige les projets affichant word_count = 0 alors que leurs chapitres sont rédigés.

CREATE OR REPLACE FUNCTION public.recompute_project_word_count(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_total integer;
BEGIN
  SELECT COALESCE(SUM(
    CASE
      WHEN COALESCE(title, '') ~* '^\s*(sommaire|table des mati)' THEN 0
      ELSE COALESCE(word_count, 0)
    END
  ), 0)
  INTO v_total
  FROM public.chapters
  WHERE project_id = p_project_id;

  UPDATE public.projects
  SET word_count = v_total
  WHERE id = p_project_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_project_word_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recompute_project_word_count(OLD.project_id);
    RETURN OLD;
  ELSE
    PERFORM public.recompute_project_word_count(NEW.project_id);
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS chapters_sync_project_word_count ON public.chapters;
CREATE TRIGGER chapters_sync_project_word_count
AFTER INSERT OR UPDATE OF content, word_count, title OR DELETE
ON public.chapters
FOR EACH ROW
EXECUTE FUNCTION public.trg_sync_project_word_count();

-- Backfill de tous les projets existants
UPDATE public.projects p
SET word_count = COALESCE((
  SELECT SUM(
    CASE
      WHEN COALESCE(c.title, '') ~* '^\s*(sommaire|table des mati)' THEN 0
      ELSE COALESCE(c.word_count, 0)
    END
  )
  FROM public.chapters c
  WHERE c.project_id = p.id
), 0);
