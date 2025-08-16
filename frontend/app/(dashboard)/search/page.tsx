'use client';

import { useEffect, useState } from 'react';
import { useSearchStore } from '@/lib/store/search';
import SearchBar from '@/components/search/SearchBar';
import SearchFilters from '@/components/search/SearchFilters';
import ProductGrid from '@/components/search/ProductGrid';
import SearchResults from '@/components/search/SearchResults';
import { Filter, Loader2 } from 'lucide-react';

export default function SearchPage() {
  const [showFilters, setShowFilters] = useState(true);
  const { search, isLoading, products, total, filters } = useSearchStore();

  // Perform initial search on mount
  useEffect(() => {
    search(1);
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <h1 className="text-2xl font-bold">Luxury Resale</h1>
            <SearchBar />
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Mobile filter toggle */}
        <div className="lg:hidden mb-4">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <Filter className="h-4 w-4" />
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </button>
        </div>

        <div className="flex gap-8">
          {/* Filters Sidebar */}
          <aside className={`${showFilters ? 'block' : 'hidden'} lg:block w-full lg:w-64 flex-shrink-0`}>
            <SearchFilters />
          </aside>

          {/* Results */}
          <main className="flex-1">
            <SearchResults />
            
            {isLoading && products.length === 0 ? (
              <div className="flex justify-center items-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
              </div>
            ) : products.length > 0 ? (
              <ProductGrid products={products} />
            ) : (
              <div className="text-center py-12">
                <p className="text-gray-500">No products found matching your criteria</p>
                <button
                  onClick={() => {
                    useSearchStore.getState().resetFilters();
                    search(1);
                  }}
                  className="mt-4 px-4 py-2 bg-black text-white rounded-md hover:bg-gray-900"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}