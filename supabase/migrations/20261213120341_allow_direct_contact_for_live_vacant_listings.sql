CREATE OR REPLACE FUNCTION public.get_available_owner_contact_for_property(p_property_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  phone text,
  verification_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    o.id,
    o.name,
    o.phone,
    o.verification_status
  FROM public.properties AS p
  JOIN public.owners AS o
    ON o.id = p.owner_id
  JOIN public.users AS u
    ON u.id = auth.uid()
  WHERE auth.uid() IS NOT NULL
    AND (
      lower(coalesce(u.role, '')) IN ('tenant', 'renter')
      OR 'tenant' = ANY(coalesce(u.roles, ARRAY[]::text[]))
      OR 'renter' = ANY(coalesce(u.roles, ARRAY[]::text[]))
    )
    AND p.id = p_property_id
    AND p.deleted_at IS NULL
    AND (
      (
        coalesce(p.listing_type, 'home') = 'home'
        AND lower(coalesce(p.status, '')) IN ('pending', 'verified')
        AND NOT EXISTS (
          SELECT 1
          FROM public.property_occupancies AS po
          WHERE po.property_id = p.id
            AND po.released_at IS NULL
        )
      )
      OR
      (
        coalesce(p.listing_type, 'home') <> 'home'
        AND coalesce(p.available_beds, 0) > 0
        AND lower(coalesce(p.status, '')) IN ('pending', 'verified', 'partially_occupied')
      )
    )
    AND nullif(btrim(coalesce(o.phone, '')), '') IS NOT NULL
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_available_owner_contact_for_property(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_available_owner_contact_for_property(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.get_available_owner_contact_for_property(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_available_owner_contact_for_property(uuid) TO authenticated;
