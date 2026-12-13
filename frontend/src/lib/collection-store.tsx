import { createContext, useContext, useState, type PropsWithChildren } from 'react'
import { demoActivities, type CollectionActivity } from '@/lib/demo-data'

type ActivityInput = Omit<CollectionActivity, 'id'> & { id?: string }
type CollectionStoreValue = {
  activities: CollectionActivity[]
  saveActivity: (activity: ActivityInput) => CollectionActivity
}

const CollectionStore = createContext<CollectionStoreValue | null>(null)

export function CollectionStoreProvider({ children }: PropsWithChildren) {
  const [activities, setActivities] = useState(demoActivities)

  function saveActivity(input: ActivityInput) {
    const saved = { ...input, id: input.id || `ACT-LOCAL-${Date.now()}` }
    setActivities((current) => input.id ? current.map((activity) => activity.id === input.id ? saved : activity) : [saved, ...current])
    return saved
  }

  return <CollectionStore.Provider value={{ activities, saveActivity }}>{children}</CollectionStore.Provider>
}

export function useCollectionStore() {
  const value = useContext(CollectionStore)
  if (!value) throw new Error('useCollectionStore harus berada di dalam CollectionStoreProvider')
  return value
}
