let query = supabaseAdmin
  .from('products')
  .select('*', { count: 'exact' })
  .order('sold_count', { ascending: false })
  .order('rating_avg', { ascending: false })
  .order('created_at', { ascending: false });