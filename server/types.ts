export interface SearchInput {
  city: string;
  checkIn: string;
  checkOut: string;
  simulate?: { A?: string; B?: string }; // demo only: mock supplier behaviour
}
export interface Hotel { hotelId: string; name: string; price: number }
export type SearchResult =
  | { status: 'ok'; hotel: Hotel & { supplier: 'A' | 'B' } }
  | { status: 'no_hotels'; message: string }
  | { status: 'cancelled' };
