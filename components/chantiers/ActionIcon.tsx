'use client'

import {
    FileText,
    Receipt,
    HardHat,
    Mail,
    CircleDashed,
    Calendar,
    MessageSquare,
    Layout,
    Play,
    Package,
    ClipboardCheck,
    Camera,
    MapPin,
    Palette,
    Sparkles,
    GitBranch,
    Timer,
} from 'lucide-react'

export function ActionIcon({
    actionType,
    size = 18,
    className = '',
}: {
    actionType?: string
    size?: number
    className?: string
}) {
    switch (actionType) {
        case 'play':
            return <Play size={size} className={className} />
        case 'quote':
            return <FileText size={size} className={className} />
        case 'invoice':
            return <Receipt size={size} className={className} />
        case 'setup':
            return <HardHat size={size} className={className} />
        case 'site_visit':
            return <MapPin size={size} className={className} />
        case 'client_choice':
            return <Palette size={size} className={className} />
        case 'email':
            return <Mail size={size} className={className} />
        case 'calendar':
            return <Calendar size={size} className={className} />
        case 'material_order':
            return <Package size={size} className={className} />
        case 'cleaning':
            return <Sparkles size={size} className={className} />
        case 'reception_report':
            return <ClipboardCheck size={size} className={className} />
        case 'photo_report':
            return <Camera size={size} className={className} />
        case 'slack':
            return <MessageSquare size={size} className={className} />
        case 'trello':
            return <Layout size={size} className={className} />
        case 'condition':
            return <GitBranch size={size} className={className} />
        case 'delay':
            return <Timer size={size} className={className} />
        default:
            return <CircleDashed size={size} className={className} />
    }
}
