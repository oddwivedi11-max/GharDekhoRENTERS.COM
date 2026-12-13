-- Keep the location-review security-definer RPC available to signed-in admins only.
REVOKE ALL ON FUNCTION public.admin_get_property_location_review() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_get_property_location_review() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_get_property_location_review() TO authenticated;
