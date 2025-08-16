'use client';

import { useSearchStore } from '@/lib/store/search';
import { ArrowUpDown } from 'lucide-react';

export default function SearchResults() {
  const { total, filters, setFilters, search } = useSearchStore();

  const sortOptions = [
    { value: 'relevance', label: 'Most Relevant' },
    { value: 'price_asc', label: 'Price: Low to High' },
    { value: 'price_desc', label: 'Price: High to Low' },
    { value: 'newest', label: 'Newest First' },
  ];

  const handleSortChange = (value: string) => {
    setFilters({ sortBy: value as any });
    search(1);
  };

  return (
    <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <h2 className="text-2xl font-bold">
          {filters.query ? `Results for "${filters.query}"` : 'All Products'}
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          {total} {total === 1 ? 'product' : 'products'} found
        </p>
      </div>

      <div className="flex items-center gap-2">
        <ArrowUpDown className="h-4 w-4 text-gray-400" />
        <select
          value={filters.sortBy || 'relevance'}
          onChange={(e) => handleSortChange(e.target.value)}
          className="px-3 py-1 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-black focus:border-transparent"
        >
          {sortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}