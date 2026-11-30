// CreativeHub variant_id for each Stripe product SKU.
// A null entry blocks ordering for that SKU until the id is filled in.
export const theprintspaceVariantIdBySku: Record<string, string | null> = {
    print_flames_A3: "e37b5c31-73d5-4997-a8be-e030d0cbc067",
    "print_marble-lake_A3": null,
    "print_moonlight-1_A3": null,
    "print_moonlight-2_A3": null,
    "print_nebula-1_50x70": "df44d288-8274-4f85-ba26-0aeea2c8e30c",
    "print_nebula-2_50x70": "e3866781-0a10-46d4-9da3-be1dea2de63e",
    "print_nebula-3_50x70": "f79746b2-4391-479f-8ce4-9b7f3e68c2cc",
}

export const getVariantIdForSku = (sku: string | null): string | null => {
    if (!sku) return null
    return theprintspaceVariantIdBySku[sku] ?? null
}
