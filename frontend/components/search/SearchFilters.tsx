'use client';

import { useState } from 'react';
import { useSearchStore } from '@/lib/store/search';
import { ChevronDown, ChevronUp } from 'lucide-react';

const BRANDS = [
  'Chanel', 'Louis Vuitton', 'Hermès', 'Gucci', 'Prada', 'Dior',
  'Balenciaga', 'Saint Laurent', 'Bottega Veneta', 'Celine',
  'Fendi', 'Versace', 'Givenchy', 'Valentino', 'Burberry'
];

const CONDITIONS = [
  { value: 'new', label: 'New with tags' },
  { value: 'excellent', label: 'Excellent' },
  { value: 'very_good', label: 'Very Good' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' }
];

const CATEGORIES = [
  'Handbags', 'Shoes', 'Clothing', 'Jewelry', 'Watches',
  'Accessories', 'Sunglasses', 'Belts', 'Scarves', 'Wallets'
];

const PLATFORMS = [
  { value: 'ebay', label: 'eBay' },
  { value: 'vestiaire', label: 'Vestiaire Collective' },
  { value: 'therealreal', label: 'The RealReal' },
  { value: 'fashionphile', label: 'Fashionphile' },
  { value: 'rebag', label: 'Rebag' }
];

export default function SearchFilters() {
  const { filters, setFilters, search, facets } = useSearchStore();
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['price', 'brands', 'condition'])
  );

  const toggleSection = (section: string) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(section)) {
      newExpanded.delete(section);
    } else {
      newExpanded.add(section);
    }
    setExpandedSections(newExpanded);
  };

  const handlePriceChange = (type: 'min' | 'max', value: string) => {
    const price = value ? parseInt(value) : undefined;
    setFilters({ [type === 'min' ? 'minPrice' : 'maxPrice']: price });
  };

  const handleMultiSelect = (
    filterKey: 'brands' | 'categories' | 'conditions' | 'platforms',
    value: string
  ) => {
    const current = filters[filterKey] || [];
    const updated = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    setFilters({ [filterKey]: updated });
  };

  const applyFilters = () => {
    search(1);
  };

  return (
    <div className="bg-white rounded-lg shadow p-4 space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">Filters</h2>
        <button
          onClick={() => {
            useSearchStore.getState().resetFilters();
            search(1);
          }}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          Clear all
        </button>
      </div>

      {/* Price Range */}
      <div className="border-b pb-4">
        <button
          onClick={() => toggleSection('price')}
          className="flex justify-between items-center w-full text-left"
        >
          <span className="font-medium">Price</span>
          {expandedSections.has('price') ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        {expandedSections.has('price') && (
          <div className="mt-3 flex gap-2">
            <input
              type="number"
              placeholder="Min"
              value={filters.minPrice || ''}
              onChange={(e) => handlePriceChange('min', e.target.value)}
              className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
            />
            <span className="self-center">-</span>
            <input
              type="number"
              placeholder="Max"
              value={filters.maxPrice || ''}
              onChange={(e) => handlePriceChange('max', e.target.value)}
              className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
            />
          </div>
        )}
      </div>

      {/* Brands */}
      <div className="border-b pb-4">
        <button
          onClick={() => toggleSection('brands')}
          className="flex justify-between items-center w-full text-left"
        >
          <span className="font-medium">Brands</span>
          {expandedSections.has('brands') ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        {expandedSections.has('brands') && (
          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
            {(facets?.brands || BRANDS.map(b => ({ name: b, count: 0 }))).map((brand) => (
              <label key={brand.name} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={filters.brands?.includes(brand.name) || false}
                  onChange={() => handleMultiSelect('brands', brand.name)}
                  className="rounded border-gray-300 text-black focus:ring-black"
                />
                <span>{brand.name}</span>
                {brand.count > 0 && (
                  <span className="text-gray-500">({brand.count})</span>
                )}
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Condition */}
      <div className="border-b pb-4">
        <button
          onClick={() => toggleSection('condition')}
          className="flex justify-between items-center w-full text-left"
        >
          <span className="font-medium">Condition</span>
          {expandedSections.has('condition') ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        {expandedSections.has('condition') && (
          <div className="mt-3 space-y-2">
            {CONDITIONS.map((condition) => (
              <label key={condition.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={filters.conditions?.includes(condition.value) || false}
                  onChange={() => handleMultiSelect('conditions', condition.value)}
                  className="rounded border-gray-300 text-black focus:ring-black"
                />
                <span>{condition.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Categories */}
      <div className="border-b pb-4">
        <button
          onClick={() => toggleSection('categories')}
          className="flex justify-between items-center w-full text-left"
        >
          <span className="font-medium">Categories</span>
          {expandedSections.has('categories') ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        {expandedSections.has('categories') && (
          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
            {CATEGORIES.map((category) => (
              <label key={category} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={filters.categories?.includes(category) || false}
                  onChange={() => handleMultiSelect('categories', category)}
                  className="rounded border-gray-300 text-black focus:ring-black"
                />
                <span>{category}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Platforms */}
      <div className="pb-4">
        <button
          onClick={() => toggleSection('platforms')}
          className="flex justify-between items-center w-full text-left"
        >
          <span className="font-medium">Platform</span>
          {expandedSections.has('platforms') ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        {expandedSections.has('platforms') && (
          <div className="mt-3 space-y-2">
            {PLATFORMS.map((platform) => (
              <label key={platform.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={filters.platforms?.includes(platform.value) || false}
                  onChange={() => handleMultiSelect('platforms', platform.value)}
                  className="rounded border-gray-300 text-black focus:ring-black"
                />
                <span>{platform.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={applyFilters}
        className="w-full py-2 bg-black text-white rounded-md hover:bg-gray-900 transition-colors"
      >
        Apply Filters
      </button>
    </div>
  );
}