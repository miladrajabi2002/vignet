import { redirect } from 'next/navigation'

/**
 * Categories are managed in a sheet over the products list now; old links and
 * bookmarks land there with the sheet open.
 */
export default function CategoriesPage() {
  redirect('/products?categories=1')
}
