export type MealSlot = 'breakfast' | 'lunch' | 'dinner';
export type MemberRole = 'host' | 'member';
export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface RoomSettings {
  mealSlots: Record<MealSlot, boolean>;
  weekStartsOn?: WeekStartsOn;
  mealPeopleEnabled?: boolean;
}

export interface Room { id: string; name: string; inviteCode: string; hostMemberId: string; createdAt: string; settings?: RoomSettings; }
export interface Member { id: string; name: string; role: MemberRole; deviceId: string; joinedAt: string; }
export interface Recipe { id: string; name: string; category: string; ingredients: string[]; note: string; url: string; createdAt: string; updatedAt: string; }
export interface MealPlan { id: string; date: string; slot: MealSlot; recipeId: string; peopleCount?: number; }
export interface ShoppingItem { id: string; name: string; checked: boolean; source: 'auto' | 'manual'; rangeKey?: string; }
export interface RoomData { schemaVersion: 1; version: number; room: Room; members: Member[]; recipes: Recipe[]; mealPlans: MealPlan[]; shoppingItems: ShoppingItem[]; }
export interface UserRoomMembership { roomId: string; memberId: string; name: string; role: MemberRole; joinedAt: string; updatedAt: string; }
export interface UserProfile { schemaVersion: 1; deviceId: string; name: string; rooms: UserRoomMembership[]; createdAt: string; updatedAt: string; }
